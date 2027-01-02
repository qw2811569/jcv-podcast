#!/usr/bin/env python3
"""Check byte-for-byte parity of shared drive-feed files against the formal root branch.

Stdlib only, Python 3.9+, safe for `python3 -I`.
Never skips: if the target ref is absent locally, it attempts `git fetch`;
any fetch failure or missing ref exits non-zero.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import subprocess
import sys

DEFAULT_REMOTE = "origin"
DEFAULT_BRANCH = "release/p3-drive-flow-v3"
DEFAULT_REF = f"{DEFAULT_REMOTE}/{DEFAULT_BRANCH}"

PARITY_FILES = (
    "podcast/tools/build-ambush-data.py",
    "podcast/tools/build-ambush-data.test.py",
    "podcast/tools/build-ambush-data-holidays.test.py",
    "podcast/tools/lib/shared_rules.py",
    "podcast/tools/lib/shared-rules.json",
    "podcast/tools/lib/emergency-closures.json",
    "podcast/tools/lib/emergency-closures.mjs",
    "podcast/tools/lib/calendar-date.mjs",
    "podcast/tools/lib/market-closure.mjs",
    "podcast/tools/lib/scorecard-window.mjs",
    "podcast/tools/lib/sha256.mjs",
    "podcast/tools/lib/pinned-python.mjs",
)


def _git(repo_root: Path, *args: str) -> subprocess.CompletedProcess[bytes]:
    return subprocess.run(
        ["git", "-C", str(repo_root), *args],
        capture_output=True,
        check=False,
    )


def _has_commit(repo_root: Path, ref: str) -> bool:
    res = _git(repo_root, "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}")
    return res.returncode == 0


def ensure_ref(repo_root: Path, ref: str, remote: str, branch: str) -> tuple[bool, str | None]:
    if _has_commit(repo_root, ref):
        return True, None
    expected_remote_ref = f"{remote}/{branch}"
    if ref == expected_remote_ref:
        refspec = f"refs/heads/{branch}:refs/remotes/{remote}/{branch}"
        fetch_res = _git(repo_root, "fetch", "--no-tags", remote, refspec)
    else:
        fetch_res = _git(repo_root, "fetch", "--no-tags", remote, branch)
    if fetch_res.returncode != 0:
        detail = fetch_res.stderr.decode("utf-8", errors="replace").strip()
        return False, f"ERROR: 無法抓取正式根分支 {ref}（git fetch {remote} {branch} 失敗：{detail}）"
    if not _has_commit(repo_root, ref):
        return False, f"ERROR: 抓取後仍找不到正式根分支 {ref}"
    return True, None


def check_parity(
    repo_root: Path,
    *,
    ref: str = DEFAULT_REF,
    remote: str = DEFAULT_REMOTE,
    branch: str = DEFAULT_BRANCH,
    files: tuple[str, ...] = PARITY_FILES,
) -> tuple[bool, list[str]]:
    ok, err = ensure_ref(repo_root, ref, remote, branch)
    if not ok:
        return False, [err or f"ERROR: 找不到 {ref}"]
    errors: list[str] = []
    for rel in files:
        shown = _git(repo_root, "show", f"{ref}:{rel}")
        if shown.returncode != 0:
            errors.append(
                f"MISMATCH: {rel} 在正式根分支（{ref}）上找不到，請確認正式根分支版本並從正式根分支搬過來"
            )
            continue
        local_path = repo_root / rel
        if local_path.is_symlink() or not local_path.is_file():
            errors.append(
                f"MISMATCH: {rel} 與正式根分支（{ref}）不同（本機缺檔或不是一般檔），請從正式根分支搬過來（git show {ref}:{rel} > {rel}）"
            )
            continue
        local_bytes = local_path.read_bytes()
        if local_bytes != shown.stdout:
            errors.append(
                f"MISMATCH: {rel} 與正式根分支（{ref}）不同，請從正式根分支搬過來（git show {ref}:{rel} > {rel}）"
            )
    return len(errors) == 0, errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--ref", default=DEFAULT_REF)
    parser.add_argument("--remote", default=DEFAULT_REMOTE)
    parser.add_argument("--branch", default=DEFAULT_BRANCH)
    args = parser.parse_args(argv)
    ok, errors = check_parity(
        args.repo_root.resolve(),
        ref=args.ref,
        remote=args.remote,
        branch=args.branch,
    )
    if not ok:
        for line in errors:
            print(line, file=sys.stderr)
        return 1
    print(f"OK: {len(PARITY_FILES)} 個共用檔與 {args.ref} 逐位元組一致")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
