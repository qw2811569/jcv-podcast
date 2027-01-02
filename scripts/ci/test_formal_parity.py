#!/usr/bin/env python3
"""Offline unit tests for scripts/ci/check_formal_parity.py."""
from __future__ import annotations

from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().with_name("check_formal_parity.py")
sys.path.insert(0, str(SCRIPT.parent))
import check_formal_parity as mod  # noqa: E402


def _git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", "-C", str(cwd), *args],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed: {proc.stderr}")
    return proc.stdout.strip()


class FormalParityTest(unittest.TestCase):
    def test_shared_python_resolver_is_checked(self) -> None:
        self.assertIn("podcast/tools/lib/pinned-python.mjs", mod.PARITY_FILES)

    def _make_remote_and_clone(self, base: Path, *, with_formal_branch: bool = True) -> tuple[Path, Path]:
        remote = base / "remote.git"
        seed = base / "seed"
        clone = base / "clone"
        _git(base, "init", "--bare", "-q", "-b", "release/p3-drive-flow-v3", str(remote))
        seed.mkdir()
        _git(seed, "init", "-q", "-b", "base/jp73-drive-feed")
        _git(seed, "config", "user.email", "test@example.invalid")
        _git(seed, "config", "user.name", "Test")
        for idx, rel in enumerate(mod.PARITY_FILES):
            target = seed / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(f"content-{idx}\n".encode("utf-8"))
        _git(seed, "add", ".")
        _git(seed, "commit", "-qm", "initial")
        _git(seed, "remote", "add", "origin", str(remote))
        _git(seed, "push", "-q", "origin", "base/jp73-drive-feed")
        if with_formal_branch:
            _git(seed, "push", "-q", "origin", "HEAD:refs/heads/release/p3-drive-flow-v3")
        _git(base, "clone", "-q", "--single-branch", "-b", "base/jp73-drive-feed", str(remote), str(clone))
        return remote, clone

    def _run(self, clone: Path) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, "-I", str(SCRIPT), "--repo-root", str(clone)],
            capture_output=True,
            text=True,
            check=False,
        )

    def test_fetches_missing_ref_and_passes_when_identical(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            _, clone = self._make_remote_and_clone(Path(tmp))
            # Confirm single-branch clone does not have origin/release/p3-drive-flow-v3 yet.
            check_ref = subprocess.run(
                ["git", "-C", str(clone), "rev-parse", "--verify", "--quiet", "origin/release/p3-drive-flow-v3"],
                capture_output=True,
            )
            self.assertNotEqual(check_ref.returncode, 0)
            res = self._run(clone)
            self.assertEqual(res.returncode, 0, res.stderr)
            self.assertIn("逐位元組一致", res.stdout)

    def test_single_byte_diff_fails_with_file_and_copy_message(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            _, clone = self._make_remote_and_clone(Path(tmp))
            target_rel = mod.PARITY_FILES[0]
            target = clone / target_rel
            target.write_bytes(target.read_bytes() + b"x")
            res = self._run(clone)
            self.assertEqual(res.returncode, 1)
            self.assertIn(target_rel, res.stderr)
            self.assertIn("從正式根分支搬過來", res.stderr)

    def test_missing_local_file_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            _, clone = self._make_remote_and_clone(Path(tmp))
            target_rel = mod.PARITY_FILES[-1]
            (clone / target_rel).unlink()
            res = self._run(clone)
            self.assertEqual(res.returncode, 1)
            self.assertIn(target_rel, res.stderr)
            self.assertIn("從正式根分支搬過來", res.stderr)

    def test_unfetchable_branch_fails_without_skipping(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            _, clone = self._make_remote_and_clone(Path(tmp), with_formal_branch=False)
            res = self._run(clone)
            self.assertEqual(res.returncode, 1)
            self.assertIn("無法抓取正式根分支", res.stderr)


if __name__ == "__main__":
    unittest.main()
