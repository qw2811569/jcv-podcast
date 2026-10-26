#!/usr/bin/env python3
"""Run the three sealed desktop supplemental groups concurrently and retain raw bytes."""

from __future__ import annotations

import argparse
import base64
import ctypes
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
from typing import Any

GROUPS = {
    "calendar": (
        "podcast/tools/prepare-research-mainline-calendar.test.mjs",
        "podcast/tools/record-research-mainline-missed.test.mjs",
        "podcast/tools/lib/prior-debt-context.test.mjs",
    ),
    "desktop": (
        "podcast/tools/lib/podcast-source-freeze.test.mjs",
        "podcast/tools/lib/author-resume-authority.test.mjs",
        "podcast/tools/ep65-writer-cap.test.mjs",
        "podcast/tools/ep65-writer-stream.test.mjs",
        "podcast/tools/ep65-writer-recovery.test.mjs",
    ),
    "receipts": (
        "podcast/tools/run-cowork-handoff.test.mjs",
        "podcast/tools/run-podcast-inbox-job.test.mjs",
        "podcast/tools/cowork-receipt-freshness.test.mjs",
        "podcast/tools/lib/cowork-handoff-receipt.test.mjs",
    ),
}
CHUNK_BYTES = 24 * 1024
TERM_GRACE_SECONDS = 2.0
PR_SET_CHILD_SUBREAPER = 36
PROTECTED = (
    ".github/workflows/podcast-ci.yml",
    ".github/workflows/friday-operator-ci.yml",
    "scripts/ci/p3-wake.py",
    "scripts/ci/p3-guest.py",
    "scripts/ci/jcv-p3-ci-runner.service",
    "scripts/ci/p3-runner-readback.py",
    "podcast/tools/friday-ci-contract.test.mjs",
    ".github/workflows/podcast-desktop-preflight-native.yml",
    ".github/workflows/podcast-desktop-preflight.yml",
    "scripts/ci/podcast-desktop-preflight.py",
    "scripts/ci/podcast-desktop-preflight.test.py",
)


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def proc_identity(pid: int) -> dict[str, Any] | None:
    try:
        raw = Path(f"/proc/{pid}/stat").read_text()
        close = raw.rfind(")")
        fields = raw[close + 2 :].split()
        return {
            "pid": pid,
            "state": fields[0],
            "ppid": int(fields[1]),
            "pgrp": int(fields[2]),
            "session": int(fields[3]),
            "start_ticks": int(fields[19]),
            "argv": Path(f"/proc/{pid}/cmdline").read_bytes().replace(b"\0", b" ").decode("utf-8", "replace").strip(),
        }
    except (FileNotFoundError, ProcessLookupError, PermissionError, ValueError, IndexError):
        return None


def group_members(pgid: int) -> list[dict[str, Any]]:
    members = []
    for entry in Path("/proc").iterdir():
        if entry.name.isdigit():
            item = proc_identity(int(entry.name))
            if item and item["pgrp"] == pgid:
                members.append(item)
    return sorted(members, key=lambda item: item["pid"])


def set_subreaper() -> bool:
    try:
        return ctypes.CDLL(None, use_errno=True).prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) == 0
    except (AttributeError, OSError):
        return False


def raw_record(path: Path) -> dict[str, Any]:
    data = path.read_bytes()
    chunks = []
    for offset in range(0, len(data), CHUNK_BYTES):
        chunk = data[offset : offset + CHUNK_BYTES]
        chunks.append({"offset": offset, "bytes": len(chunk), "base64": base64.b64encode(chunk).decode("ascii")})
    return {"path": str(path), "bytes": len(data), "sha256": sha256(data), "chunks": chunks}


def emit_raw(group: str, stream: str, record: dict[str, Any]) -> None:
    print(f"JCV_RAW_BEGIN group={group} stream={stream} bytes={record['bytes']} sha256={record['sha256']}")
    for chunk in record["chunks"]:
        print(f"JCV_RAW_CHUNK group={group} stream={stream} offset={chunk['offset']} bytes={chunk['bytes']} base64={chunk['base64']}")
    print(f"JCV_RAW_END group={group} stream={stream} bytes={record['bytes']} sha256={record['sha256']}")


def integrity_failures(
    groups: list[dict[str, Any]], expected_count: int, overlap: bool,
    residuals: list[dict[str, Any]], *, require_overlap: bool = True,
) -> list[dict[str, Any]]:
    """Fail closed on incomplete process, raw-stream, overlap, or cleanup evidence."""
    failures = list(residuals)
    if len(groups) != expected_count:
        failures.append({"kind": "not_all_groups_spawned", "expected": expected_count, "actual": len(groups)})
    if require_overlap and not overlap:
        failures.append({"kind": "overlap_not_proven"})
    for result in groups:
        if result.get("exit") is None:
            failures.append({"kind": "missing_exit", "name": result.get("name")})
        for stream in ("stdout", "stderr"):
            raw = result.get(stream)
            if not isinstance(raw, dict) or not isinstance(raw.get("sha256"), str) or not isinstance(raw.get("bytes"), int):
                failures.append({"kind": "missing_raw", "name": result.get("name"), "stream": stream})
    return failures


def product_specs(repo: Path) -> list[dict[str, Any]]:
    specs = []
    for name, files in GROUPS.items():
        absolute = [str(repo / relative) for relative in files]
        specs.append({"name": name, "argv": ["node", "--test", "--test-concurrency=1", *absolute], "cwd": str(repo)})
    return specs


def repository_pins(repo: Path) -> dict[str, str]:
    paths = list(PROTECTED) + [relative for files in GROUPS.values() for relative in files]
    return {relative: sha256((repo / relative).read_bytes()) for relative in paths}


def _safe_signal(run: dict[str, Any], sig: int) -> dict[str, Any]:
    expected = run["identity"]
    current = proc_identity(run["pid"])
    members = group_members(run["pgid"])
    result = {"signal": signal.Signals(sig).name, "at": utc_now(), "members_before": members, "sent": False}
    # start_new_session makes a unique group. Never signal if the leader identity changed
    # or a member escaped that group; unknown ownership is an incomplete cleanup.
    if current and (current["start_ticks"] != expected["start_ticks"] or current["pgrp"] != run["pgid"]):
        result["error"] = "leader identity changed"
        return result
    if any(member["session"] != run["sid"] for member in members):
        result["error"] = "foreign session in owned process group"
        return result
    if members:
        try:
            os.killpg(run["pgid"], sig)
            result["sent"] = True
        except ProcessLookupError:
            result["gone_before_signal"] = True
    return result


def run_supervisor(
    repo: Path,
    output: Path,
    deadline_seconds: float,
    specs: list[dict[str, Any]] | None = None,
    *,
    term_grace_seconds: float = TERM_GRACE_SECONDS,
    require_overlap: bool = True,
) -> tuple[int, dict[str, Any]]:
    repo = repo.resolve(strict=True)
    output = output.resolve()
    if output.exists():
        raise ValueError(f"output already exists: {output}")
    output.mkdir(mode=0o700, parents=True)
    os.chmod(output, 0o700)
    specs = product_specs(repo) if specs is None else specs
    if not specs or len({spec["name"] for spec in specs}) != len(specs):
        raise ValueError("spec names must be non-empty and unique")

    pins_before = repository_pins(repo)
    receipt: dict[str, Any] = {
        "schema": "podcast-desktop-preflight-supervisor/v1",
        "repo": str(repo),
        "output": str(output),
        "started_utc": utc_now(),
        "started_monotonic": time.monotonic(),
        "deadline_seconds": deadline_seconds,
        "subreaper": set_subreaper(),
        "groups": [],
        "snapshots": [],
        "cleanup": [],
        "repository_pins_before": pins_before,
    }
    runs: list[dict[str, Any]] = []
    spawn_failure: dict[str, Any] | None = None
    requested_signal: int | None = None

    def notice(sig: int, _frame: Any) -> None:
        nonlocal requested_signal
        if requested_signal is None:
            requested_signal = sig

    old_handlers = {sig: signal.getsignal(sig) for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP)}
    for sig in old_handlers:
        signal.signal(sig, notice)
    started = time.monotonic()
    try:
        for spec in specs:
            group_dir = output / spec["name"]
            work = group_dir / "work"
            tmp = group_dir / "tmp"
            runtime = group_dir / "output"
            for directory in (group_dir, work, tmp, runtime):
                directory.mkdir(mode=0o700)
                os.chmod(directory, 0o700)
            stdout_path, stderr_path = group_dir / "stdout.bin", group_dir / "stderr.bin"
            env = os.environ.copy()
            env.update({"TMPDIR": str(tmp), "TMP": str(tmp), "TEMP": str(tmp), "JCV_PREFLIGHT_OUTPUT": str(runtime)})
            out_handle, err_handle = stdout_path.open("xb"), stderr_path.open("xb")
            launched_utc, launched_mono = utc_now(), time.monotonic()
            try:
                child = subprocess.Popen(
                    list(spec["argv"]), cwd=spec.get("cwd", str(work)), env=env,
                    stdin=subprocess.DEVNULL, stdout=out_handle, stderr=err_handle,
                    start_new_session=True, shell=False,
                )
            except BaseException as error:
                out_handle.close(); err_handle.close()
                spawn_failure = {"name": spec["name"], "type": type(error).__name__, "error": str(error), "at": utc_now()}
                break
            identity = proc_identity(child.pid)
            if not identity or identity["pgrp"] != child.pid or identity["session"] != child.pid:
                spawn_failure = {"name": spec["name"], "type": "IdentityError", "error": "new session identity unavailable", "at": utc_now()}
            run = {
                "name": spec["name"], "argv": list(spec["argv"]), "cwd": spec.get("cwd", str(work)),
                "work": str(work), "tmp": str(tmp), "runtime_output": str(runtime),
                "process": child, "pid": child.pid, "pgid": child.pid, "sid": child.pid,
                "identity": identity or {}, "started_utc": launched_utc, "started_monotonic": launched_mono,
                "stdout_path": stdout_path, "stderr_path": stderr_path,
                "stdout_handle": out_handle, "stderr_handle": err_handle, "exit": None,
            }
            runs.append(run)
            if spawn_failure:
                break

        overlap = False
        timed_out = False
        while runs and any(run["process"].poll() is None for run in runs):
            now = time.monotonic()
            snapshot = []
            for run in runs:
                item = proc_identity(run["pid"])
                if item:
                    item["name"] = run["name"]
                    item["start_matches"] = item["start_ticks"] == run["identity"].get("start_ticks")
                    snapshot.append(item)
            live = [item for item in snapshot if item["state"] != "Z" and item["start_matches"]]
            receipt["snapshots"].append({"utc": utc_now(), "monotonic": now, "processes": snapshot})
            if len(live) >= 2:
                overlap = True
            if requested_signal is not None or spawn_failure is not None:
                break
            if now - started >= deadline_seconds:
                timed_out = True
                break
            time.sleep(0.02)

        cleanup_needed = timed_out or requested_signal is not None or spawn_failure is not None
        if cleanup_needed:
            for run in runs:
                receipt["cleanup"].append({"name": run["name"], "term": _safe_signal(run, signal.SIGTERM)})
            grace_end = time.monotonic() + term_grace_seconds
            while time.monotonic() < grace_end and any(group_members(run["pgid"]) for run in runs):
                time.sleep(0.02)
            for index, run in enumerate(runs):
                if group_members(run["pgid"]):
                    receipt["cleanup"][index]["kill"] = _safe_signal(run, signal.SIGKILL)

        for run in runs:
            try:
                run["exit"] = run["process"].wait(timeout=max(2.0, term_grace_seconds + 1.0))
            except subprocess.TimeoutExpired:
                run["exit"] = None
            run["wait_observed_utc"] = utc_now()
            run["wait_observed_monotonic"] = time.monotonic()
            run["stdout_handle"].close(); run["stderr_handle"].close()

        # A direct test process can exit after daemonizing a descendant. The
        # descendant is still ours by unique session, and must not escape even
        # when every direct child reported zero.
        post_wait_cleanup = []
        for run in runs:
            if group_members(run["pgid"]):
                post_wait_cleanup.append({"name": run["name"], "reason": "post_direct_wait", "term": _safe_signal(run, signal.SIGTERM)})
        if post_wait_cleanup:
            grace_end = time.monotonic() + term_grace_seconds
            while time.monotonic() < grace_end and any(group_members(run["pgid"]) for run in runs):
                time.sleep(0.02)
            for item in post_wait_cleanup:
                run = next(candidate for candidate in runs if candidate["name"] == item["name"])
                if group_members(run["pgid"]):
                    item["kill"] = _safe_signal(run, signal.SIGKILL)
            receipt["cleanup"].extend(post_wait_cleanup)
            reap_end = time.monotonic() + term_grace_seconds
            while time.monotonic() < reap_end and any(
                item and item[0]["state"] != "Z" for run in runs if (item := group_members(run["pgid"]))
            ):
                time.sleep(0.02)

        # Reap only children adopted by this subreaper that still belong to one of our
        # unique sessions. WNOHANG avoids consuming unrelated children.
        owned_sessions = {run["sid"] for run in runs}
        adopted = []
        for entry in Path("/proc").iterdir():
            if not entry.name.isdigit():
                continue
            item = proc_identity(int(entry.name))
            if item and item["ppid"] == os.getpid() and item["session"] in owned_sessions:
                try:
                    waited, status = os.waitpid(item["pid"], os.WNOHANG)
                    adopted.append({"identity": item, "waited": waited, "status": status if waited else None})
                except ChildProcessError:
                    adopted.append({"identity": item, "already_reaped": True})
        receipt["adopted_reaps"] = adopted
        receipt["overlap_proven"] = overlap
        receipt["timed_out"] = timed_out
        receipt["requested_signal"] = signal.Signals(requested_signal).name if requested_signal else None
        receipt["spawn_failure"] = spawn_failure

        primary = None
        if spawn_failure:
            primary = {"kind": "spawn", **spawn_failure}
        elif requested_signal is not None:
            primary = {"kind": "signal", "signal": signal.Signals(requested_signal).name, "exit": 128 + requested_signal}
        elif timed_out:
            primary = {"kind": "timeout", "exit": 124}
        for run in runs:
            stdout = raw_record(run["stdout_path"])
            stderr = raw_record(run["stderr_path"])
            emit_raw(run["name"], "stdout", stdout)
            emit_raw(run["name"], "stderr", stderr)
            result = {key: value for key, value in run.items() if key not in {"process", "stdout_handle", "stderr_handle", "stdout_path", "stderr_path"}}
            result.update({"stdout": stdout, "stderr": stderr, "signal": -run["exit"] if isinstance(run["exit"], int) and run["exit"] < 0 else None})
            receipt["groups"].append(result)
            if primary is None and run["exit"] != 0:
                primary = {"kind": "group", "name": run["name"], "exit": run["exit"]}

        residuals = []
        for run in runs:
            residual = group_members(run["pgid"])
            if residual:
                residuals.append({"kind": "residual_processes", "name": run["name"], "residual": residual})
        cleanup_failures = integrity_failures(receipt["groups"], len(specs), overlap, residuals, require_overlap=require_overlap)
        pins_after = repository_pins(repo)
        receipt["repository_pins_after"] = pins_after
        receipt["repository_pins_unchanged"] = pins_after == pins_before
        if pins_after != pins_before:
            cleanup_failures.append({"kind": "repository_pin_drift", "before": pins_before, "after": pins_after})
        receipt["primary_failure"] = primary
        receipt["cleanup_failures"] = cleanup_failures
        if requested_signal is not None:
            exit_code = 128 + requested_signal
        elif timed_out:
            exit_code = 124
        elif primary and primary.get("kind") == "group" and isinstance(primary.get("exit"), int):
            exit_code = primary["exit"] or 1
        elif primary or cleanup_failures:
            exit_code = 1
        else:
            exit_code = 0
        receipt["exit"] = exit_code
        receipt["finished_utc"] = utc_now()
        receipt["finished_monotonic"] = time.monotonic()
        receipt_path = output / "receipt.json"
        receipt_path.write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n")
        print(f"JCV_RECEIPT path={receipt_path} bytes={receipt_path.stat().st_size} sha256={sha256(receipt_path.read_bytes())}")
        return exit_code, receipt
    finally:
        for sig, handler in old_handlers.items():
            signal.signal(sig, handler)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--deadline-seconds", required=True, type=float)
    args = parser.parse_args()
    if args.deadline_seconds <= 0 or args.deadline_seconds > 900:
        parser.error("--deadline-seconds must be in (0, 900]")
    return args


def main() -> int:
    args = parse_args()
    for relative in sum((list(files) for files in GROUPS.values()), []):
        path = args.repo.resolve() / relative
        if not path.is_file():
            print(f"missing sealed test: {path}", file=sys.stderr)
            return 2
    try:
        status, _receipt = run_supervisor(args.repo, args.output, args.deadline_seconds)
        return status
    except (OSError, ValueError) as error:
        print(f"supervisor setup failed: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
