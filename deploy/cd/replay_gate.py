#!/usr/bin/env python3
"""Replay gate for jcv-podcast auto-CD (JP-104). Stdlib only, Python 3.9+, safe for `python3 -I -B`.

  check-pr  Validate deploy/cd/replay-result.json against deploy/vm-runtime-manifest.json (CI `fast`).
  gate      prepare_release step 0: exit 0 (valid receipt / all diffs reasoned), 76 (human needed), 1 (error).
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import signal
import subprocess
import sys
import tempfile
from typing import Any

EXIT_BUSY = 75
EXIT_NEEDS_HUMAN = 76
UNFINISHED_LIMIT = 3
SHA40_RE = re.compile(r"^[0-9a-f]{40}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
REPLAY_RESULT_REL = "deploy/cd/replay-result.json"
VM_MANIFEST_REL = "deploy/vm-runtime-manifest.json"
RESULT_SCHEMA = "jcv.podcast-replay-result/v1"
RECEIPT_SCHEMA = "jcv.podcast-replay/v1"
PENDING_SCHEMA = "jcv.podcast-replay-pending/v1"
DEFAULT_EPISODES = ("EP82", "EP83", "EP84")
DEFAULT_REPLAY_SCRIPT = "/Volumes/JCV-Projects/tools/replay/replay.py"
DEFAULT_REPLAY_WORK_DIR = "/Volumes/JCV-Projects/tmp/replay"
DEFAULT_RECEIPTS_DIR = "/Volumes/JCV-Projects/tools/replay-receipts"
DEFAULT_REPO_DIR = "/Volumes/JCV-Projects/app/jcv-podcast"


class _LockBusy(RuntimeError):
    pass


@contextmanager
def _acquire_replay_lock(work_dir: Path, target: str):
    if work_dir.is_symlink():
        raise RuntimeError(f"replay work dir is symlink: {work_dir}")
    work_dir.mkdir(parents=True, exist_ok=True, mode=0o755)
    lock_path = work_dir / f"now-{target}.lock"
    if lock_path.is_symlink():
        raise RuntimeError(f"replay lock path is symlink: {lock_path}")
    flags = os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0)
    fd = os.open(str(lock_path), flags, 0o600)
    locked = False
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            locked = True
        except OSError as exc:
            if isinstance(exc, BlockingIOError) or exc.errno in (errno.EAGAIN, errno.EACCES):
                raise _LockBusy() from None
            raise
        yield lock_path
    finally:
        try:
            if locked:
                fcntl.flock(fd, fcntl.LOCK_UN)
        finally:
            os.close(fd)


def _resolve_replay_python(source_dir: Path) -> str:
    fallback_root = Path(__file__).resolve().parents[2]
    for candidate_root in (source_dir, fallback_root):
        mod_path = candidate_root / "podcast/tools/lib/pinned_python.py"
        if mod_path.is_file() and not mod_path.is_symlink():
            ns = runpy.run_path(str(mod_path))
            try:
                return ns["resolve_pinned_python"](repo_root=candidate_root, notify=False)
            except ns["PinnedPythonError"] as exc:
                raise RuntimeError(str(exc)) from None
    msg = "PINNED_PYTHON_MISSING: 找不到 podcast/tools/lib/pinned_python.py（不退回 Homebrew）"
    print(msg, file=sys.stderr)
    raise RuntimeError(msg)


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _atomic_write_json(path: Path, data: object, mode: int = 0o600) -> None:
    if path.is_symlink():
        raise ValueError(f"refusing to write symlink: {path}")
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp")
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), mode)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.chmod(str(tmp), mode)
        os.replace(str(tmp), str(path))
    finally:
        if tmp.exists() or tmp.is_symlink():
            tmp.unlink(missing_ok=True)


def _read_json_regular(path: Path, label: str) -> dict[str, Any]:
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"{label} missing or not a regular file: {path}")
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"{label} must be a JSON object")
    return data


def _is_sha_or_none(val: Any) -> bool:
    return val is None or (isinstance(val, str) and SHA256_RE.fullmatch(val) is not None)


def _validate_diff_row(row: Any, *, require_reason: bool, label: str) -> list[str]:
    if not isinstance(row, dict):
        return [f"{label}: row must be an object"]
    errs: list[str] = []
    if not isinstance(row.get("episode"), str) or not row["episode"].strip():
        errs.append(f"{label}.episode must be a non-empty string")
    if not isinstance(row.get("file"), str) or not row["file"].strip():
        errs.append(f"{label}.file must be a non-empty string")
    old_s, new_s = row.get("old_sha256"), row.get("new_sha256")
    if not _is_sha_or_none(old_s) or not _is_sha_or_none(new_s) or old_s == new_s:
        errs.append(f"{label}: invalid or equal old_sha256/new_sha256")
    if require_reason and (not isinstance(row.get("reason"), str) or not row["reason"].strip()):
        errs.append(f"{label}.reason must be a non-empty string")
    return errs


def validate_replay_result(doc: Any, expected_manifest_sha: str | None = None) -> list[str]:
    if not isinstance(doc, dict):
        return ["replay-result must be a JSON object"]
    errs: list[str] = []
    if doc.get("schema") != RESULT_SCHEMA:
        errs.append(f"schema must be {RESULT_SCHEMA!r}")
    m_sha = doc.get("vm_runtime_manifest_sha256")
    if not isinstance(m_sha, str) or not SHA256_RE.fullmatch(m_sha):
        errs.append("vm_runtime_manifest_sha256 must be 64-char lowercase hex")
    elif expected_manifest_sha is not None and m_sha != expected_manifest_sha:
        errs.append(f"vm_runtime_manifest_sha256 mismatch ({m_sha[:12]} != {expected_manifest_sha[:12]})")
    if not isinstance(doc.get("fixture_set"), str) or not SHA256_RE.fullmatch(doc["fixture_set"]):
        errs.append("fixture_set must be 64-char lowercase hex")
    diffs = doc.get("differences")
    if not isinstance(diffs, list):
        errs.append("differences must be an array")
    else:
        for i, row in enumerate(diffs):
            errs.extend(_validate_diff_row(row, require_reason=True, label=f"differences[{i}]"))
    return errs


def check_pr(repo_root: Path) -> tuple[bool, list[str]]:
    m_path, r_path = repo_root / VM_MANIFEST_REL, repo_root / REPLAY_RESULT_REL
    if m_path.is_symlink() or not m_path.is_file():
        return False, [f"missing {VM_MANIFEST_REL}"]
    try:
        m_bytes = m_path.read_bytes()
        m_doc = json.loads(m_bytes.decode("utf-8"))
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        return False, [f"invalid {VM_MANIFEST_REL}: {exc}"]
    if not isinstance(m_doc, dict) or not isinstance(m_doc.get("files"), list):
        return False, [f"invalid {VM_MANIFEST_REL} structure"]
    if any(isinstance(r, dict) and r.get("path") == REPLAY_RESULT_REL for r in m_doc["files"]):
        return False, [f"{REPLAY_RESULT_REL} must not be listed in {VM_MANIFEST_REL}"]
    try:
        r_doc = _read_json_regular(r_path, REPLAY_RESULT_REL)
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        return False, [str(exc)]
    errs = validate_replay_result(r_doc, expected_manifest_sha=_sha256_bytes(m_bytes))
    return len(errs) == 0, errs


def _validate_receipt_core(receipt: Any, target: str, prev_sha: str, sha: str, inputs_sha: str) -> list[str]:
    if not isinstance(receipt, dict):
        return ["receipt must be a JSON object"]
    errs: list[str] = []
    if receipt.get("schema") != RECEIPT_SCHEMA:
        errs.append(f"receipt schema must be {RECEIPT_SCHEMA!r}")
    for key, exp in (("target", target), ("release_sha", sha), ("baseline_sha", prev_sha), ("inputs_sha256", inputs_sha)):
        if receipt.get(key) != exp:
            errs.append(f"receipt {key} mismatch")
    episodes = receipt.get("episodes")
    if not isinstance(episodes, list) or not all(isinstance(e, str) and e for e in episodes):
        return errs + ["receipt episodes invalid"]
    missing = [e for e in DEFAULT_EPISODES if e not in episodes]
    if missing:
        errs.append(f"receipt missing episodes: {', '.join(missing)}")
    exp_out, compared = receipt.get("expected_outputs"), receipt.get("compared")
    if not isinstance(exp_out, dict) or not isinstance(compared, dict):
        errs.append("receipt expected_outputs/compared must be objects")
    else:
        for ep in episodes:
            ev, cv = exp_out.get(ep), compared.get(ep)
            if not isinstance(ev, int) or isinstance(ev, bool) or ev <= 0:
                errs.append(f"receipt expected_outputs[{ep}] must be > 0")
            elif not isinstance(cv, int) or isinstance(cv, bool) or cv < ev:
                errs.append(f"receipt compared[{ep}] ({cv!r}) < expected_outputs[{ep}] ({ev})")
    exps = receipt.get("expectations")
    if not isinstance(exps, list) or not exps:
        errs.append("receipt expectations must be a non-empty array")
    else:
        covered = {item["episode"] for item in exps if isinstance(item, dict) and item.get("ok") is True and isinstance(item.get("episode"), str)}
        if any(not isinstance(item, dict) or item.get("ok") is not True for item in exps):
            errs.append("receipt contains non-passing expectation")
        for ep in episodes:
            if ep not in covered:
                errs.append(f"receipt expectations missing episode {ep}")
    diffs = receipt.get("differences")
    if not isinstance(diffs, list):
        errs.append("receipt differences must be an array")
    else:
        for i, row in enumerate(diffs):
            errs.extend(_validate_diff_row(row, require_reason=False, label=f"receipt.differences[{i}]"))
    return errs


def is_valid_passing_receipt(receipt: Any, target: str, prev_sha: str, sha: str, inputs_sha: str) -> bool:
    return (
        not _validate_receipt_core(receipt, target, prev_sha, sha, inputs_sha)
        and receipt.get("result") == "pass"
        and all(isinstance(d.get("reason"), str) and bool(d["reason"].strip()) for d in receipt["differences"])
    )


def _read_inputs_sha(receipts_dir: Path) -> str:
    p = receipts_dir / "inputs.sha256"
    if p.is_symlink() or not p.is_file():
        raise RuntimeError(f"missing inputs.sha256: {p}")
    tokens = p.read_text(encoding="utf-8").strip().split()
    if not tokens or not SHA256_RE.fullmatch(tokens[0]):
        raise RuntimeError(f"invalid inputs.sha256 in {p}")
    return tokens[0]


def _git(repo_dir: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", "-C", str(repo_dir), *args], capture_output=True, text=True, check=False)


def _resolve_git_repo(repo_dir_arg: str | None, source_dir: Path, repo_name: str, sha: str) -> Path:
    if repo_dir_arg:
        cand = Path(repo_dir_arg)
        if not cand.exists() or _git(cand, "cat-file", "-e", f"{sha}^{{commit}}").returncode != 0:
            raise RuntimeError(f"git repo does not contain {sha}: {cand}")
        return cand
    cands = [source_dir]
    if len(source_dir.parents) >= 3:
        cands.append(source_dir.parents[2] / "mirrors" / f"{repo_name.replace('/', '__')}.git")
    cands.append(Path(DEFAULT_REPO_DIR))
    for cand in cands:
        if cand.exists() and ((cand / ".git").exists() or (cand / "HEAD").is_file()):
            if _git(cand, "cat-file", "-e", f"{sha}^{{commit}}").returncode == 0:
                return cand
    raise RuntimeError(f"unable to locate git repository containing {sha}")


def _read_git_result(repo_dir: Path, commit: str) -> tuple[str | None, dict[str, Any] | None]:
    rev = _git(repo_dir, "rev-parse", "--verify", f"{commit}:{REPLAY_RESULT_REL}")
    if rev.returncode != 0:
        return None, None
    shown = _git(repo_dir, "show", f"{commit}:{REPLAY_RESULT_REL}")
    if shown.returncode != 0:
        raise RuntimeError(f"failed to read {commit}:{REPLAY_RESULT_REL}")
    doc = json.loads(shown.stdout)
    if not isinstance(doc, dict):
        raise RuntimeError(f"{commit}:{REPLAY_RESULT_REL} must be a JSON object")
    return rev.stdout.strip(), doc


def _append_step(steps: list[dict[str, Any]], doc: dict[str, Any]) -> None:
    m_sha = doc.get("vm_runtime_manifest_sha256")
    if steps and m_sha and steps[-1].get("vm_runtime_manifest_sha256") == m_sha:
        merged: dict[tuple[Any, Any], dict[str, Any]] = {}
        for src in (steps[-1], doc):
            for row in src.get("differences") if isinstance(src.get("differences"), list) else []:
                if isinstance(row, dict):
                    merged[(row.get("episode"), row.get("file"))] = row
        steps[-1] = {**doc, "differences": list(merged.values())}
    else:
        steps.append(doc)


def _chain_reason_steps(steps: list[dict[str, Any]]) -> dict[tuple[str, str, str | None, str | None], str]:
    chains: dict[tuple[str, str], dict[str, Any]] = {}
    for doc in steps:
        for row in doc.get("differences") if isinstance(doc.get("differences"), list) else []:
            if not isinstance(row, dict):
                continue
            ep, rel = row.get("episode"), row.get("file")
            old_s, new_s = row.get("old_sha256"), row.get("new_sha256")
            reason = row["reason"].strip() if isinstance(row.get("reason"), str) else ""
            if not isinstance(ep, str) or not isinstance(rel, str):
                continue
            cur = chains.get((ep, rel))
            if cur is None:
                chains[(ep, rel)] = {"old": old_s, "new": new_s, "reasons": [reason] if reason else [], "broken": not bool(reason)}
            elif not cur["broken"] and cur["old"] == old_s and reason:
                cur["new"] = new_s
                cur["reasons"] = [reason]
            elif not cur["broken"] and cur["new"] == old_s and reason:
                cur["new"] = new_s
                cur["reasons"].append(reason)
            else:
                cur["broken"] = True
    return {
        (ep, rel, c["old"], c["new"]): "；".join(c["reasons"])
        for (ep, rel), c in chains.items()
        if not c["broken"] and c["reasons"] and c["old"] != c["new"]
    }


def _collect_mainline_reasons(
    repo_dir: Path, prev_sha: str, sha: str, source_dir: Path,
) -> tuple[bool, dict[tuple[str, str, str | None, str | None], str], list[str]]:
    hist = _git(repo_dir, "rev-list", "--first-parent", sha)
    if hist.returncode != 0:
        raise RuntimeError(f"git rev-list --first-parent failed: {hist.stderr.strip()[:200]}")
    ancestors = hist.stdout.splitlines()
    if prev_sha not in ancestors:
        return False, {}, []
    chain = list(reversed(ancestors[: ancestors.index(prev_sha)]))
    last_blob, _ = _read_git_result(repo_dir, prev_sha)
    sha_blob, _ = _read_git_result(repo_dir, sha)
    steps: list[dict[str, Any]] = []
    fixture_sets: list[str] = []
    for commit in chain:
        blob, doc = _read_git_result(repo_dir, commit)
        if doc is None:
            continue
        if isinstance(doc.get("fixture_set"), str) and doc["fixture_set"]:
            fixture_sets.append(doc["fixture_set"])
        if blob != last_blob:
            last_blob = blob
            _append_step(steps, doc)
    src_result = source_dir / REPLAY_RESULT_REL
    if src_result.is_file() and not src_result.is_symlink():
        src_doc = _read_json_regular(src_result, REPLAY_RESULT_REL)
        src_blob = subprocess.run(
            ["git", "hash-object", "--stdin"], input=src_result.read_bytes(), capture_output=True, check=False
        ).stdout.decode("ascii", errors="ignore").strip()
        if src_blob != sha_blob:
            if isinstance(src_doc.get("fixture_set"), str) and src_doc["fixture_set"]:
                fixture_sets.append(src_doc["fixture_set"])
            _append_step(steps, src_doc)
    return True, _chain_reason_steps(steps), fixture_sets


def _load_supplemental_reasons(
    replay_script: Path, state_dir: Path, target: str, prev_sha: str, sha: str,
) -> tuple[dict[tuple[str, str, str | None, str | None], str], str | None]:
    reasons: dict[tuple[str, str, str | None, str | None], str] = {}
    supp_fixture: str | None = None
    for path in (
        replay_script.parent / "reasons" / f"{target}-{prev_sha[:8]}-{sha[:8]}.json",
        state_dir / f"reasons-{prev_sha}-{sha}.json",
    ):
        if not path.is_file() or path.is_symlink():
            continue
        parsed = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(parsed, dict):
            rows = parsed.get("differences") if isinstance(parsed.get("differences"), list) else []
            if isinstance(parsed.get("fixture_set"), str) and parsed["fixture_set"]:
                supp_fixture = parsed["fixture_set"]
        elif isinstance(parsed, list):
            rows = parsed
        else:
            continue
        for row in rows:
            if isinstance(row, dict) and isinstance(row.get("reason"), str) and row["reason"].strip():
                reasons[(row.get("episode"), row.get("file"), row.get("old_sha256"), row.get("new_sha256"))] = row["reason"].strip()
    return reasons, supp_fixture


def _recheck_before_pass(receipts_dir: Path, inputs_sha: str, receipt_path: Path, existing_bytes: bytes | None) -> int | None:
    if _read_inputs_sha(receipts_dir) != inputs_sha:
        print("真檔剛換組，下一輪再跑")
        print("真檔剛換組，下一輪再跑", file=sys.stderr)
        return EXIT_BUSY
    if existing_bytes is not None:
        if receipt_path.is_symlink() or not receipt_path.is_file() or receipt_path.read_bytes() != existing_bytes:
            print("收據剛被換掉，下一輪再看")
            print("收據剛被換掉，下一輪再看", file=sys.stderr)
            return EXIT_BUSY
    return None


def _emit_needs_human(unreasoned_count: int, *, fixture_changed: bool = False, msg: str | None = None) -> int:
    if msg:
        print(msg)
        print(msg, file=sys.stderr)
        return EXIT_NEEDS_HUMAN
    if fixture_changed:
        print("真檔換過了")
        print("真檔換過了", file=sys.stderr)
    line = f"有 {unreasoned_count} 個檔跟上一版不一樣，還沒寫原因"
    print(line)
    print(line, file=sys.stderr)
    return EXIT_NEEDS_HUMAN


class _ReplayUnfinished(RuntimeError):
    def __init__(self, kind: str, detail: str = "") -> None:
        self.kind = kind
        self.detail = detail
        super().__init__(f"{kind}：{detail}" if detail else kind)


def _to_str(val: str | bytes | None) -> str:
    if val is None:
        return ""
    if isinstance(val, bytes):
        return val.decode("utf-8", errors="replace")
    return val


def _tail_output(out: str | bytes | None, err: str | bytes | None, limit: int = 300) -> str:
    text = _to_str(err).strip() or _to_str(out).strip()
    return text[-limit:] if len(text) > limit else text


def _clear_unfinished(path: Path) -> None:
    if path.exists() and not path.is_symlink():
        path.unlink(missing_ok=True)


def _record_unfinished(path: Path, target: str, prev_sha: str, sha: str, exc: _ReplayUnfinished) -> int:
    count = 0
    if path.is_file() and not path.is_symlink():
        try:
            prev_doc = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(prev_doc, dict) and isinstance(prev_doc.get("count"), int) and not isinstance(prev_doc.get("count"), bool) and prev_doc["count"] >= 0:
                count = prev_doc["count"]
        except (OSError, UnicodeDecodeError, ValueError):
            count = 0
    count += 1
    _atomic_write_json(path, {
        "target": target,
        "prev_sha": prev_sha,
        "sha": sha,
        "count": count,
        "last_kind": exc.kind,
        "last_reason": str(exc),
    }, mode=0o600)
    if count >= UNFINISHED_LIMIT:
        msg = (
            f"重跑工具連 3 次沒跑完：{exc}"
            if count == UNFINISHED_LIMIT
            else f"重跑工具連 3 次沒跑完（累計 {count} 次）：{exc}"
        )
        return _emit_needs_human(0, msg=msg)
    line = f"重跑工具沒跑完（第 {count}/{UNFINISHED_LIMIT} 次，下一輪再試）：{exc}"
    print(line)
    print(line, file=sys.stderr)
    return EXIT_BUSY


def _run_replay(
    replay_script: Path, receipts_dir: Path, target: str, prev_sha: str, sha: str,
    repo_dir: Path, python_bin: str, timeout_sec: float,
    reasons_for_run: dict[tuple[str, str, str | None, str | None], str],
) -> int:
    if replay_script.is_symlink() or not replay_script.is_file():
        raise RuntimeError(f"missing replay script: {replay_script}")
    receipt_path = receipts_dir / target / f"{sha}.json"
    if receipt_path.is_symlink():
        raise RuntimeError(f"receipt path is symlink: {receipt_path}")
    if receipt_path.exists():
        receipt_path.rename(receipt_path.with_name(f"{sha}.stale.{os.getpid()}"))

    rows = [{"episode": k[0], "file": k[1], "old_sha256": k[2], "new_sha256": k[3], "reason": v} for k, v in reasons_for_run.items()]
    fd, tmp_name = tempfile.mkstemp(prefix="replay-reasons-", suffix=".json")
    tmp_reasons = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(rows, fh, ensure_ascii=False, indent=2)
        argv = [python_bin, "-B", str(replay_script), target, "--baseline", prev_sha, "--release", sha, "--repo", str(repo_dir), "--reasons", str(tmp_reasons)]
        try:
            proc = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, start_new_session=True)
        except OSError as exc:
            raise RuntimeError(f"replay.py failed to start: {type(exc).__name__}") from None
        try:
            out, err = proc.communicate(timeout=timeout_sec)
        except subprocess.TimeoutExpired as exc:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            try:
                out_after, err_after = proc.communicate(timeout=5)
            except subprocess.TimeoutExpired:
                proc.wait()
                out_after, err_after = exc.stdout, exc.stderr
            else:
                if not out_after and exc.stdout:
                    out_after = exc.stdout
                if not err_after and exc.stderr:
                    err_after = exc.stderr
            tail = _tail_output(_to_str(out_after), _to_str(err_after))
            detail = f"replay.py 超過 {timeout_sec:.1f}s" + (f"；{tail}" if tail else "")
            raise _ReplayUnfinished("超過時限", detail) from None
    finally:
        tmp_reasons.unlink(missing_ok=True)

    tail = _tail_output(out, err)
    if proc.returncode < 0:
        detail = f"replay.py 收到訊號 {-proc.returncode} (rc={proc.returncode})" + (f"；{tail}" if tail else "")
        raise _ReplayUnfinished("被訊號砍掉", detail)
    if proc.returncode == EXIT_BUSY:
        detail = "replay.py 回傳 75" + (f"；{tail}" if tail else "")
        raise _ReplayUnfinished("結束碼 75", detail)
    if proc.returncode not in (0, 1):
        raise RuntimeError(f"replay.py exited with {proc.returncode}: {tail}")
    if receipt_path.is_symlink():
        raise RuntimeError(f"receipt path is symlink: {receipt_path}")
    if not receipt_path.is_file():
        detail = f"replay.py 結束碼 {proc.returncode} 但未產出收據 {receipt_path}" + (f"；{tail}" if tail else "")
        raise _ReplayUnfinished("未產出收據", detail)
    return proc.returncode


def run_gate(args: argparse.Namespace) -> int:
    prev_sha, sha = args.prev_sha, args.sha
    if not SHA40_RE.fullmatch(sha) or not SHA40_RE.fullmatch(prev_sha):
        raise RuntimeError(f"prev_sha and sha must be 40-char hex (got prev={prev_sha!r}, sha={sha!r})")
    source_dir, runtime_root = Path(args.source_dir), Path(args.runtime_root)
    if source_dir.is_symlink() or not source_dir.is_dir() or runtime_root.is_symlink() or not runtime_root.is_dir():
        raise RuntimeError("invalid source_dir or runtime_root")

    replay_script, receipts_dir = Path(args.replay_script), Path(args.receipts_dir)
    state_dir = Path(args.state_dir) if args.state_dir else (runtime_root / ".cd-replay-state")
    target = args.target
    inputs_sha = _read_inputs_sha(receipts_dir)
    unfinished_path = state_dir / f"unfinished-{prev_sha}-{sha}.json"
    receipt_path = receipts_dir / target / f"{sha}.json"
    existing: Any = None
    existing_bytes: bytes | None = None
    if receipt_path.is_file() and not receipt_path.is_symlink():
        try:
            existing_bytes = receipt_path.read_bytes()
            existing = json.loads(existing_bytes.decode("utf-8"))
        except (OSError, UnicodeDecodeError, ValueError):
            existing = None
            existing_bytes = None
        if is_valid_passing_receipt(existing, target, prev_sha, sha, inputs_sha):
            busy_rc = _recheck_before_pass(receipts_dir, inputs_sha, receipt_path, existing_bytes)
            if busy_rc is not None:
                return busy_rc
            _clear_unfinished(unfinished_path)
            print(json.dumps({"ok": True, "status": "RECEIPT_VALID", "receipt": str(receipt_path)}, ensure_ascii=False))
            return 0

    repo_dir = _resolve_git_repo(args.repo_dir, source_dir, args.repo, sha)
    on_mainline, pr_reasons, fixture_sets = _collect_mainline_reasons(repo_dir, prev_sha, sha, source_dir)
    if not on_mainline:
        return _emit_needs_human(0, msg="prev_sha 不在主線上，需人工確認")

    supp_reasons, supp_fixture = _load_supplemental_reasons(replay_script, state_dir, target, prev_sha, sha)
    merged_reasons = {**pr_reasons, **supp_reasons}
    fixture_mismatch = any(fs != inputs_sha for fs in fixture_sets) and supp_fixture != inputs_sha

    pending_path = state_dir / f"pending-{prev_sha}-{sha}.json"
    receipt_data: dict[str, Any] | None = None
    if isinstance(existing, dict) and not _validate_receipt_core(existing, target, prev_sha, sha, inputs_sha):
        receipt_data = existing

    fresh_rc: int | None = None
    fresh_bytes: bytes | None = None
    if receipt_data is None:
        python_bin = _resolve_replay_python(source_dir)
        try:
            fresh_rc = _run_replay(
                replay_script, receipts_dir, target, prev_sha, sha, repo_dir,
                python_bin, float(args.timeout_sec), merged_reasons,
            )
        except _ReplayUnfinished as exc:
            return _record_unfinished(unfinished_path, target, prev_sha, sha, exc)
        _clear_unfinished(unfinished_path)
        if receipt_path.is_symlink() or not receipt_path.is_file():
            raise ValueError(f"replay receipt missing or not a regular file: {receipt_path}")
        fresh_bytes = receipt_path.read_bytes()
        receipt_data = json.loads(fresh_bytes.decode("utf-8"))
        if not isinstance(receipt_data, dict):
            raise ValueError("replay receipt must be a JSON object")
        busy_rc = _recheck_before_pass(receipts_dir, inputs_sha, receipt_path, fresh_bytes)
        if busy_rc is not None:
            return busy_rc
    else:
        _clear_unfinished(unfinished_path)

    core_errs = _validate_receipt_core(receipt_data, target, prev_sha, sha, inputs_sha)
    if core_errs:
        raise RuntimeError("replay receipt validation failed: " + "; ".join(core_errs[:5]))

    updated_diffs: list[dict[str, Any]] = []
    unreasoned: list[dict[str, Any]] = []
    for row in receipt_data["differences"]:
        why = merged_reasons.get((row["episode"], row["file"], row["old_sha256"], row["new_sha256"]))
        entry = {**row, "reason": why}
        updated_diffs.append(entry)
        if not why:
            unreasoned.append(entry)

    receipt_data = {**receipt_data, "differences": updated_diffs}
    if unreasoned:
        _atomic_write_json(pending_path, {
            "schema": PENDING_SCHEMA, "target": target, "prev_sha": prev_sha, "sha": sha,
            "inputs_sha256": inputs_sha, "fixture_mismatch": fixture_mismatch,
            "unreasoned": unreasoned,
        }, mode=0o600)
        return _emit_needs_human(len(unreasoned), fixture_changed=fixture_mismatch)

    if fresh_rc is not None and fresh_rc != 0:
        raise RuntimeError(f"replay.py exited with {fresh_rc} despite matched reasons")

    expected_bytes = existing_bytes if fresh_rc is None else fresh_bytes
    work_dir = Path(args.replay_work_dir)
    try:
        with _acquire_replay_lock(work_dir, target):
            busy_rc = _recheck_before_pass(receipts_dir, inputs_sha, receipt_path, expected_bytes)
            if busy_rc is not None:
                return busy_rc
            receipt_data["result"] = "pass"
            _atomic_write_json(receipt_path, receipt_data, mode=0o644)
            if pending_path.exists() and not pending_path.is_symlink():
                pending_path.unlink(missing_ok=True)
    except _LockBusy:
        print("重跑工具正在跑，下一輪再試")
        print("重跑工具正在跑，下一輪再試", file=sys.stderr)
        return EXIT_BUSY
    if fixture_mismatch:
        print("真檔換過了")
        print("真檔換過了", file=sys.stderr)
    print(json.dumps({"ok": True, "status": "REPLAY_PASSED", "differences": len(updated_diffs), "receipt": str(receipt_path)}, ensure_ascii=False))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Replay gate for jcv-podcast auto-CD")
    sub = parser.add_subparsers(dest="command", required=True)
    p_chk = sub.add_parser("check-pr")
    p_chk.add_argument("--repo-root", default=str(Path(__file__).resolve().parents[2]))

    p_gate = sub.add_parser("gate")
    p_gate.add_argument("--prev-sha", default="")
    p_gate.add_argument("--sha", required=True)
    p_gate.add_argument("--source-dir", required=True)
    p_gate.add_argument("--runtime-root", required=True)
    p_gate.add_argument("--repo", default="qw2811569/jcv-podcast")
    p_gate.add_argument("--target", default="formal-root", choices=("formal-root", "drive-feed"))
    p_gate.add_argument("--replay-script", default=DEFAULT_REPLAY_SCRIPT)
    p_gate.add_argument("--replay-work-dir", default=DEFAULT_REPLAY_WORK_DIR)
    p_gate.add_argument("--receipts-dir", default=DEFAULT_RECEIPTS_DIR)
    p_gate.add_argument("--repo-dir")
    p_gate.add_argument("--state-dir")
    p_gate.add_argument("--timeout-sec", type=float, default=840.0)

    args = parser.parse_args(argv)
    if args.command == "check-pr":
        ok, errs = check_pr(Path(args.repo_root))
        if not ok:
            for item in errs:
                print(f"ERROR: {item}", file=sys.stderr)
            return 1
        print(json.dumps({"ok": True, "command": "check-pr"}, ensure_ascii=False))
        return 0
    try:
        return run_gate(args)
    except Exception as exc:
        print(json.dumps({"ok": False, "command": "gate", "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
