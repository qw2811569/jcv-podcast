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


def process_table() -> dict[int, dict[str, Any]]:
    table = {}
    for entry in Path("/proc").iterdir():
        if entry.name.isdigit() and (item := proc_identity(int(entry.name))):
            table[item["pid"]] = item
    return table


def discover_owned(runs: list[dict[str, Any]]) -> dict[int, dict[str, Any]]:
    """Record descendants only while a proven parent edge is observable."""
    table = process_table()
    changed = True
    while changed:
        changed = False
        for run in runs:
            for item in table.values():
                if item["pid"] not in run["owned"] and item["ppid"] in run["owned"]:
                    run["owned"][item["pid"]] = dict(item)
                    run["provenance"].append({"parent": item["ppid"], "child": dict(item), "at": utc_now()})
                    changed = True
    return table


def identity_live(identity: dict[str, Any], table: dict[int, dict[str, Any]]) -> bool:
    current = table.get(identity["pid"])
    return bool(current and current["start_ticks"] == identity["start_ticks"])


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
    emit_record("stream", f"{group}.{stream}", record)


def emit_record(kind: str, name: str, record: dict[str, Any]) -> None:
    """Emit a closed, log-only frame which can be independently reconstructed."""
    common = f"version=1 kind={kind} name={name} bytes={record['bytes']} sha256={record['sha256']}"
    print(f"JCV_FRAME_BEGIN {common}")
    for chunk in record["chunks"]:
        print(f"JCV_FRAME_CHUNK version=1 kind={kind} name={name} offset={chunk['offset']} bytes={chunk['bytes']} base64={chunk['base64']}")
    print(f"JCV_FRAME_END {common}")


def bytes_record(data: bytes) -> dict[str, Any]:
    chunks = []
    for offset in range(0, len(data), CHUNK_BYTES):
        chunk = data[offset : offset + CHUNK_BYTES]
        chunks.append({"offset": offset, "bytes": len(chunk), "base64": base64.b64encode(chunk).decode("ascii")})
    return {"bytes": len(data), "sha256": sha256(data), "chunks": chunks}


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


def repository_census(repo: Path) -> dict[str, Any]:
    """Byte census every tracked shared-checkout file without requiring history."""
    names = subprocess.run(["git", "ls-files", "-z"], cwd=repo, check=True, capture_output=True).stdout.split(b"\0")
    digest = hashlib.sha256()
    count = total = 0
    for raw_name in names:
        if not raw_name:
            continue
        name = os.fsdecode(raw_name)
        path = repo / name
        data = path.read_bytes()
        encoded = os.fsencode(name)
        digest.update(len(encoded).to_bytes(8, "big") + encoded)
        digest.update(len(data).to_bytes(8, "big") + hashlib.sha256(data).digest())
        count += 1
        total += len(data)
    return {"schema": "tracked-byte-census/v1", "files": count, "bytes": total, "sha256": digest.hexdigest()}


def _safe_signal(run: dict[str, Any], sig: int, fault: Any = None) -> dict[str, Any]:
    fault = fault or (lambda _point: None)
    table = process_table()
    members = [table[pid] for pid, identity in run["owned"].items() if identity_live(identity, table)]
    result = {"signal": signal.Signals(sig).name, "at": utc_now(), "members_before": members, "sent": []}
    for member in members:
        try:
            fault("cleanup_signal")
            os.kill(member["pid"], sig)
            result["sent"].append(member["pid"])
        except ProcessLookupError:
            pass
        except BaseException as error:
            result.setdefault("errors", []).append({"pid": member["pid"], "error": str(error)})
    return result


def run_supervisor(
    repo: Path,
    output: Path,
    deadline_seconds: float,
    specs: list[dict[str, Any]] | None = None,
    *,
    term_grace_seconds: float = TERM_GRACE_SECONDS,
    require_overlap: bool = True,
    fault: Any = None,
) -> tuple[int, dict[str, Any]]:
    fault = fault or (lambda _point: None)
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
    census_before = repository_census(repo)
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
        "repository_census_before": census_before,
    }
    runs: list[dict[str, Any]] = []
    baseline_children = {
        pid: item for pid, item in process_table().items() if item["ppid"] == os.getpid()
    }
    receipt["baseline_foreign_children"] = list(baseline_children.values())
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
                fault(f"mkdir:{spec['name']}:{directory.name}")
                directory.mkdir(mode=0o700)
                os.chmod(directory, 0o700)
            stdout_path, stderr_path = group_dir / "stdout.bin", group_dir / "stderr.bin"
            env = os.environ.copy()
            env.update({"TMPDIR": str(tmp), "TMP": str(tmp), "TEMP": str(tmp), "JCV_PREFLIGHT_OUTPUT": str(runtime)})
            fault(f"open:{spec['name']}")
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
                "owned": {child.pid: dict(identity)} if identity else {}, "provenance": [],
                "stdout_path": stdout_path, "stderr_path": stderr_path,
                "stdout_handle": out_handle, "stderr_handle": err_handle, "exit": None,
            }
            runs.append(run)
            if spawn_failure:
                break

        overlap = False
        timed_out = False
        while runs and any(run["process"].poll() is None for run in runs):
            fault("monitor")
            now = time.monotonic()
            discover_owned(runs)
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
            discover_owned(runs)
            for run in runs:
                receipt["cleanup"].append({"name": run["name"], "term": _safe_signal(run, signal.SIGTERM, fault)})
            grace_end = time.monotonic() + term_grace_seconds
            while time.monotonic() < grace_end and any(
                identity_live(identity, process_table()) for run in runs for identity in run["owned"].values()
            ):
                time.sleep(0.02)
            for index, run in enumerate(runs):
                if any(identity_live(identity, process_table()) for identity in run["owned"].values()):
                    receipt["cleanup"][index]["kill"] = _safe_signal(run, signal.SIGKILL, fault)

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
        discover_owned(runs)
        for run in runs:
            if any(identity_live(identity, process_table()) for identity in run["owned"].values()):
                post_wait_cleanup.append({"name": run["name"], "reason": "post_direct_wait", "term": _safe_signal(run, signal.SIGTERM, fault)})
        if post_wait_cleanup:
            grace_end = time.monotonic() + term_grace_seconds
            while time.monotonic() < grace_end and any(
                identity_live(identity, process_table()) for run in runs for identity in run["owned"].values()
            ):
                time.sleep(0.02)
            for item in post_wait_cleanup:
                run = next(candidate for candidate in runs if candidate["name"] == item["name"])
                if any(identity_live(identity, process_table()) for identity in run["owned"].values()):
                    item["kill"] = _safe_signal(run, signal.SIGKILL, fault)
            receipt["cleanup"].extend(post_wait_cleanup)
            reap_end = time.monotonic() + term_grace_seconds
            while time.monotonic() < reap_end and any(
                identity_live(identity, process_table()) for run in runs for identity in run["owned"].values()
            ):
                time.sleep(0.02)

        # Reap only children adopted by this subreaper that still belong to one of our
        # unique sessions. WNOHANG avoids consuming unrelated children.
        owned_identities = {pid: identity for run in runs for pid, identity in run["owned"].items()}
        adopted = []
        unknown_adopted = []
        for entry in Path("/proc").iterdir():
            if not entry.name.isdigit():
                continue
            item = proc_identity(int(entry.name))
            if item and item["ppid"] == os.getpid() and item["pid"] in owned_identities and identity_live(owned_identities[item["pid"]], {item["pid"]: item}):
                try:
                    waited, status = os.waitpid(item["pid"], os.WNOHANG)
                    adopted.append({"identity": item, "waited": waited, "status": status if waited else None})
                except ChildProcessError:
                    adopted.append({"identity": item, "already_reaped": True})
            elif item and item["ppid"] == os.getpid() and item["pid"] not in baseline_children:
                unknown_adopted.append(item)
        receipt["adopted_reaps"] = adopted
        receipt["unknown_adopted"] = unknown_adopted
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
            fault(f"raw:{run['name']}")
            stdout = raw_record(run["stdout_path"])
            stderr = raw_record(run["stderr_path"])
            emit_raw(run["name"], "stdout", stdout)
            emit_raw(run["name"], "stderr", stderr)
            result = {key: value for key, value in run.items() if key not in {"process", "stdout_handle", "stderr_handle", "stdout_path", "stderr_path", "owned"}}
            result.update({"stdout": stdout, "stderr": stderr, "signal": -run["exit"] if isinstance(run["exit"], int) and run["exit"] < 0 else None})
            receipt["groups"].append(result)
            if primary is None and run["exit"] != 0:
                primary = {"kind": "group", "name": run["name"], "exit": run["exit"]}

        residuals = []
        for cleanup in receipt["cleanup"]:
            for phase in ("term", "kill"):
                if cleanup.get(phase, {}).get("errors"):
                    residuals.append({"kind": "cleanup_signal_error", "name": cleanup["name"], "phase": phase,
                                      "errors": cleanup[phase]["errors"]})
        if receipt.get("unknown_adopted"):
            residuals.append({"kind": "unknown_adopted_children", "children": receipt["unknown_adopted"]})
        for reap in receipt.get("adopted_reaps", []):
            if reap.get("waited") == 0:
                residuals.append({"kind": "owned_not_reaped", "identity": reap["identity"]})
        for run in runs:
            table = process_table()
            residual = [table[pid] for pid, identity in run["owned"].items() if identity_live(identity, table)]
            if residual:
                residuals.append({"kind": "residual_processes", "name": run["name"], "residual": residual})
        cleanup_failures = integrity_failures(receipt["groups"], len(specs), overlap, residuals, require_overlap=require_overlap)
        fault("pins_after")
        pins_after = repository_pins(repo)
        census_after = repository_census(repo)
        receipt["repository_pins_after"] = pins_after
        receipt["repository_pins_unchanged"] = pins_after == pins_before
        if pins_after != pins_before:
            cleanup_failures.append({"kind": "repository_pin_drift", "before": pins_before, "after": pins_after})
        receipt["repository_census_after"] = census_after
        receipt["repository_census_unchanged"] = census_after == census_before
        if census_after != census_before:
            cleanup_failures.append({"kind": "shared_checkout_write", "before": census_before, "after": census_after})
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
        receipt_bytes = (json.dumps(receipt, indent=2, sort_keys=True) + "\n").encode()
        fault("receipt_write")
        receipt_path.write_bytes(receipt_bytes)
        emit_record("receipt", "supervisor", bytes_record(receipt_bytes))
        return exit_code, receipt
    except BaseException as error:
        # Any failure after the first Popen still converges on cleanup.  Keep the
        # first exception primary and record cleanup failures separately.
        receipt["primary_failure"] = {
            "kind": "exception", "type": type(error).__name__, "error": str(error), "at": utc_now(),
        }
        cleanup_failures = []
        try:
            discover_owned(runs)
        except BaseException as cleanup_error:
            cleanup_failures.append({"kind": "discover", "error": repr(cleanup_error)})
        for sig in (signal.SIGTERM, signal.SIGKILL):
            for run in runs:
                try:
                    result = _safe_signal(run, sig)
                    receipt["cleanup"].append({"name": run["name"], signal.Signals(sig).name.lower(): result})
                    if result.get("errors"):
                        cleanup_failures.append({"kind": "signal", "name": run["name"], "detail": result})
                except BaseException as cleanup_error:
                    cleanup_failures.append({"kind": "signal", "name": run["name"], "error": repr(cleanup_error)})
            time.sleep(min(term_grace_seconds, .1))
        for run in runs:
            try:
                run["exit"] = run["process"].wait(timeout=max(1.0, term_grace_seconds))
            except BaseException as cleanup_error:
                cleanup_failures.append({"kind": "wait", "name": run["name"], "error": repr(cleanup_error)})
            for key in ("stdout_handle", "stderr_handle"):
                try:
                    run[key].close()
                except BaseException as cleanup_error:
                    cleanup_failures.append({"kind": "close", "name": run["name"], "error": repr(cleanup_error)})
        receipt["cleanup_failures"] = cleanup_failures
        receipt["exit"] = 1
        receipt["finished_utc"] = utc_now()
        receipt["finished_monotonic"] = time.monotonic()
        receipt_bytes = (json.dumps(receipt, indent=2, sort_keys=True, default=str) + "\n").encode()
        try:
            output.mkdir(mode=0o700, parents=True, exist_ok=True)
            (output / "receipt.json").write_bytes(receipt_bytes)
        except BaseException as output_error:
            receipt["cleanup_failures"].append({"kind": "receipt_write", "error": repr(output_error)})
            receipt_bytes = (json.dumps(receipt, indent=2, sort_keys=True, default=str) + "\n").encode()
        emit_record("receipt", "supervisor", bytes_record(receipt_bytes))
        return 1, receipt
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
