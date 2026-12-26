"""Unit tests for scripts/ci/run_test_inventory.py using temporary git repos."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parent / 'run_test_inventory.py'


def run_cli(root, *args):
    return subprocess.run(
        [sys.executable, str(SCRIPT), '--root', str(root), *args],
        capture_output=True, text=True,
    )


class InventoryRepoMixin:
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        subprocess.run(['git', 'init', '-q'], cwd=self.root, check=True)
        subprocess.run(['git', 'config', 'user.email', 'test@example.invalid'], cwd=self.root, check=True)
        subprocess.run(['git', 'config', 'user.name', 'Test'], cwd=self.root, check=True)
        (self.root / '.github/workflows').mkdir(parents=True)
        (self.root / 'scripts/ci').mkdir(parents=True)
        self.write_workflow('')
        self.write_package('node --test')
        self.write_inventory({})

    def write(self, rel, text):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding='utf-8')
        return p

    def track(self, rel, text):
        self.write(rel, text)
        subprocess.run(['git', 'add', '--', rel], cwd=self.root, check=True)

    def write_workflow(self, text):
        self.write('.github/workflows/podcast-ci.yml', text)

    def write_package(self, test_ci):
        self.write('package.json', json.dumps({'scripts': {'test:ci': test_ci}}))

    def write_inventory(self, data):
        self.write('scripts/ci/test-inventory.json', json.dumps(data, ensure_ascii=False, indent=2) + '\n')


class TestInventoryCheck(InventoryRepoMixin, unittest.TestCase):
    def test_unregistered_fails_then_registered_passes(self):
        rel = 'podcast/tools/sample.test.mjs'
        self.track(rel, 'import test from "node:test";\ntest("ok", () => {});\n')
        res = run_cli(self.root, 'check')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn(rel, res.stderr)
        self.assertIn('test-inventory.json', res.stderr)

        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'check')
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertIn('OK: 1 test files verified', res.stdout)

    def test_registered_missing_file_fails(self):
        rel = 'podcast/tools/ghost.test.mjs'
        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'check')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn(rel, res.stderr)
        self.assertIn('MISSING', res.stderr)

    def test_unstaged_deleted_tracked_file_fails(self):
        rel = 'podcast/tools/deleted.test.mjs'
        self.track(rel, 'import test from "node:test";\ntest("ok", () => {});\n')
        self.write_inventory({rel: {'group': 'rest'}})
        (self.root / rel).unlink()
        res = run_cli(self.root, 'check')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn('MISSING', res.stderr)
        self.assertIn(rel, res.stderr)

    def test_excluded_requires_non_empty_reason(self):
        rel = 'podcast/tools/skipme.test.mjs'
        self.track(rel, 'import test from "node:test";\ntest("ok", () => {});\n')
        for meta in ({'group': 'excluded'}, {'group': 'excluded', 'reason': '   '}, {'group': 'excluded', 'reason': None}):
            self.write_inventory({rel: meta})
            res = run_cli(self.root, 'check')
            self.assertNotEqual(res.returncode, 0)
            self.assertIn('NO_REASON', res.stderr)
            self.assertIn(rel, res.stderr)

        self.write_inventory({rel: {'group': 'excluded', 'reason': '待複審'}})
        res = run_cli(self.root, 'check')
        self.assertEqual(res.returncode, 0, res.stderr)

    def test_fast_reference_and_ci_discover(self):
        fast_rel = 'podcast/tools/in_fast.test.mjs'
        ci_rel = 'scripts/ci/test_sample_guard.py'
        self.track(fast_rel, 'import test from "node:test";\ntest("ok", () => {});\n')
        self.track(ci_rel, 'import unittest\n')
        self.write_inventory({fast_rel: {'group': 'fast'}, ci_rel: {'group': 'fast'}})
        res = run_cli(self.root, 'check')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn(fast_rel, res.stderr)
        self.assertNotIn(ci_rel, res.stderr)

        self.write_package(f'node --test {fast_rel}')
        res = run_cli(self.root, 'check')
        self.assertEqual(res.returncode, 0, res.stderr)

    def test_chinese_path_discovered_checked_and_run(self):
        rel = 'podcast/產業地圖/中文測試.test.mjs'
        self.track(rel, 'import test from "node:test";\ntest("中文", () => {});\n')
        res = run_cli(self.root, 'check')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn(rel, res.stderr)

        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'check')
        self.assertEqual(res.returncode, 0, res.stderr)
        run_res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertEqual(run_res.returncode, 0, run_res.stdout + run_res.stderr)
        self.assertIn(rel, run_res.stdout)


class TestInventoryRun(InventoryRepoMixin, unittest.TestCase):
    def test_zero_tests_python_fails(self):
        rel = 'podcast/tools/test_zero.py'
        self.track(rel, 'import unittest\nclass T(unittest.TestCase):\n    def test_a(self): pass\n')
        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn('ZERO_TESTS', res.stdout)

    def test_zero_tests_node_fails(self):
        rel = 'podcast/tools/zero_node.test.mjs'
        self.track(rel, 'import test from "node:test";\n')
        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn('ZERO_TESTS', res.stdout)

    def test_python_fail_excludes_failures_from_pass_count(self):
        rel = 'podcast/tools/test_fail.py'
        self.track(rel, 'import unittest\nclass T(unittest.TestCase):\n    def test_a(self): self.fail("boom")\nif __name__ == "__main__": unittest.main()\n')
        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(res.returncode, 0)
        self.assertRegex(res.stdout, rf'FAIL\s+\S+\s+1\s+0\s+0\s+{rel}')

    def test_buried_failure_line_printed_before_tail(self):
        rel = 'podcast/tools/buried.test.mjs'
        self.track(rel, 'import test from "node:test";\ntest("buried_boom",()=>{throw Error("x")});\nfor(let i=0;i<30;i++) test("ok"+i,()=>{});\n')
        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn('[failure lines]', res.stderr)
        self.assertIn('not ok 1 - buried_boom', res.stderr)

    def test_invalid_scratch_env_fails_check(self):
        rel = 'podcast/tools/scratch_bad.test.mjs'
        self.track(rel, 'import test from "node:test";\ntest("ok", () => {});\n')
        for bad in ('', '123BAD', 'BAD-NAME', None):
            self.write_inventory({rel: {'group': 'rest', 'scratch_env': bad}})
            res = run_cli(self.root, 'check')
            self.assertNotEqual(res.returncode, 0)
            self.assertIn('INVALID_SCRATCH_ENV', res.stderr)
            self.assertIn(rel, res.stderr)

    def test_scratch_env_runs_test_and_cleans_up_dir(self):
        rel = 'podcast/tools/scratch_ok.test.mjs'
        marker = self.root / 'scratch-path.txt'
        self.track(
            rel,
            'import test from "node:test";\n'
            'import fs from "node:fs";\n'
            'import path from "node:path";\n'
            'const dir = process.env.DEMO_SCRATCH;\n'
            'if (dir) {\n'
            f'  fs.writeFileSync({json.dumps(str(marker))}, dir);\n'
            '  test("uses scratch", () => {\n'
            '    if (!path.isAbsolute(dir) || !fs.statSync(dir).isDirectory()) throw Error("bad scratch");\n'
            '  });\n'
            '}\n',
        )
        self.write_inventory({rel: {'group': 'rest'}})
        without_env = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(without_env.returncode, 0)
        self.assertIn('ZERO_TESTS', without_env.stdout)

        self.write_inventory({rel: {'group': 'rest', 'scratch_env': 'DEMO_SCRATCH'}})
        check_res = run_cli(self.root, 'check')
        self.assertEqual(check_res.returncode, 0, check_res.stderr)
        run_res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertEqual(run_res.returncode, 0, run_res.stdout + run_res.stderr)
        self.assertIn('PASS', run_res.stdout)
        scratch_dir = Path(marker.read_text(encoding='utf-8'))
        self.assertTrue(scratch_dir.is_absolute())
        self.assertFalse(scratch_dir.exists())

    def test_python_subtest_failures_count_distinct_methods(self):
        rel = 'podcast/tools/test_subtest_fail.py'
        self.track(
            rel,
            'import unittest\n'
            'class T(unittest.TestCase):\n'
            '    def test_ok(self):\n'
            '        self.assertTrue(True)\n'
            '    def test_multi(self):\n'
            '        for i in (1, 2):\n'
            '            with self.subTest(i=i):\n'
            '                self.fail(f"boom {i}")\n'
            'if __name__ == "__main__": unittest.main()\n',
        )
        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(res.returncode, 0)
        self.assertRegex(res.stdout, rf'FAIL\s+\S+\s+2\s+1\s+0\s+{rel}')

    def test_timeout_decodes_bytes_output_for_failure_summary(self):
        rel = 'podcast/tools/slow.test.mjs'
        self.track(
            rel,
            'console.log("not ok 1 - slow_line");\n'
            'for (let i = 0; i < 25; i++) console.log("line " + i);\n'
            'setTimeout(() => {}, 5000);\n',
        )
        self.write_inventory({rel: {'group': 'rest', 'timeout': 1}})
        res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn('TIMEOUT', res.stdout)
        self.assertIn('[failure lines]', res.stderr)
        self.assertIn('not ok 1 - slow_line', res.stderr)
        self.assertNotIn("b'", res.stderr)

    def test_all_skipped_node_fails(self):
        rel = 'podcast/tools/all_skip.test.mjs'
        self.track(rel, 'import test from "node:test";\ntest("s", t => t.skip("missing"));\n')
        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn('ALL_SKIPPED', res.stdout)

    def test_all_skipped_python_fails(self):
        rel = 'podcast/tools/test_all_skip.py'
        self.track(
            rel,
            'import unittest\nclass T(unittest.TestCase):\n'
            '    @unittest.skip("missing")\n    def test_a(self): pass\n'
            'if __name__ == "__main__": unittest.main()\n',
        )
        self.write_inventory({rel: {'group': 'rest'}})
        res = run_cli(self.root, 'run', 'rest', '1', '1')
        self.assertNotEqual(res.returncode, 0)
        self.assertIn('ALL_SKIPPED', res.stdout)

    def test_sharding_runs_subset_and_prints_table(self):
        a = 'podcast/tools/a_ok.test.mjs'
        b = 'podcast/tools/test_b_ok.py'
        self.track(a, 'import test from "node:test";\ntest("a", () => {});\n')
        self.track(
            b,
            'import unittest\nclass T(unittest.TestCase):\n    def test_b(self): self.assertTrue(True)\n'
            'if __name__ == "__main__": unittest.main()\n',
        )
        self.write_inventory({a: {'group': 'rest'}, b: {'group': 'rest'}})
        r1 = run_cli(self.root, 'run', 'rest', '1', '2')
        r2 = run_cli(self.root, 'run', 'rest', '2', '2')
        self.assertEqual(r1.returncode, 0, r1.stdout + r1.stderr)
        self.assertEqual(r2.returncode, 0, r2.stdout + r2.stderr)
        self.assertIn('STATUS', r1.stdout)
        self.assertIn(a, r1.stdout)
        self.assertNotIn(b, r1.stdout)
        self.assertIn(b, r2.stdout)
        self.assertNotIn(a, r2.stdout)


if __name__ == '__main__':
    unittest.main()
