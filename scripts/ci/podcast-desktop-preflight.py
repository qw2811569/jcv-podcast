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
                parent = table.get(item["ppid"])
                saved_parent = run["owned"].get(item["ppid"])
                if (item["pid"] not in run["owned"] and parent and saved_parent
                        and parent["start_ticks"] == saved_parent["start_ticks"]):
                    run["owned"][item["pid"]] = dict(item)
                    run["provenance"].append({
                        "parent": dict(parent), "child": dict(item), "at": utc_now(),
                    })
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


def finalize_owned(
    runs: list[dict[str, Any]], baseline_foreign: dict[int, dict[str, Any]], *,
    deadline_monotonic: float, term_grace_seconds: float, fault: Any = None,
) -> dict[str, Any]:
    """Boundedly terminate and reap only children whose identity chain is proven."""
    fault = fault or (lambda _point: None)
    result: dict[str, Any] = {
        "direct_results": [], "adopted_reaps": [], "residual": [],
        "unknown_adopted": [], "actions": [], "failures": [], "complete": False,
    }

    def note_failure(kind: str, **detail: Any) -> None:
        result["failures"].append({"kind": kind, **detail})

    try:
        discover_owned(runs)
    except BaseException as error:
        note_failure("discover", error=repr(error))

    # All still-live proven identities, including descendants that changed group/session,
    # converge here on the same bounded TERM/KILL path.
    for sig, phase in ((signal.SIGTERM, "term"), (signal.SIGKILL, "kill")):
        for run in runs:
            try:
                action = {"name": run["name"], "phase": phase, "detail": _safe_signal(run, sig, fault)}
                if phase == "term" and run["process"].poll() is not None and action["detail"]["members_before"]:
                    action["reason"] = "post_direct_wait"
                result["actions"].append(action)
                if action["detail"].get("errors"):
                    note_failure("cleanup_signal_error", name=run["name"], phase=phase,
                                 errors=action["detail"]["errors"])
            except BaseException as error:
                note_failure("signal", name=run["name"], phase=phase, error=repr(error))
        until = min(deadline_monotonic, time.monotonic() + term_grace_seconds)
        while time.monotonic() < until:
            table = process_table()
            if not any(identity_live(identity, table) for run in runs for identity in run["owned"].values()):
                break
            time.sleep(.01)

    for run in runs:
        try:
            remaining = max(0.0, deadline_monotonic - time.monotonic())
            run["exit"] = run["process"].wait(timeout=remaining)
        except subprocess.TimeoutExpired:
            run["exit"] = None
            note_failure("direct_wait_timeout", name=run["name"], pid=run["pid"])
        except BaseException as error:
            run["exit"] = None
            note_failure("direct_wait", name=run["name"], pid=run["pid"], error=repr(error))
        run["wait_observed_utc"] = utc_now()
        run["wait_observed_monotonic"] = time.monotonic()
        result["direct_results"].append({
            "name": run["name"], "identity": run["identity"], "exit": run["exit"],
            "waited": run["exit"] is not None,
        })
        for key in ("stdout_handle", "stderr_handle"):
            try:
                run[key].close()
            except BaseException as error:
                note_failure("close", name=run["name"], stream=key, error=repr(error))

    direct_pids = {run["pid"] for run in runs}
    reaped: set[int] = set()
    while time.monotonic() <= deadline_monotonic:
        try:
            table = discover_owned(runs)
        except BaseException as error:
            note_failure("discover", error=repr(error))
            table = process_table()
        owned = {pid: identity for run in runs for pid, identity in run["owned"].items() if pid not in direct_pids}
        progress = False
        for pid, identity in owned.items():
            if pid in reaped:
                continue
            current = table.get(pid)
            if current and current["start_ticks"] != identity["start_ticks"]:
                note_failure("adopted_identity_changed", identity=identity, current=current)
                reaped.add(pid)
                continue
            try:
                waited, status = os.waitpid(pid, os.WNOHANG)
            except ChildProcessError:
                # Absence is acceptable only when the identity is also absent from census.
                if current is None:
                    result["adopted_reaps"].append({"identity": identity, "already_reaped": True})
                    reaped.add(pid); progress = True
                else:
                    note_failure("adopted_not_child", identity=identity)
                    reaped.add(pid)
            except BaseException as error:
                note_failure("adopted_wait", identity=identity, error=repr(error)); reaped.add(pid)
            else:
                if waited == pid:
                    result["adopted_reaps"].append({"identity": identity, "waited": waited, "status": status})
                    reaped.add(pid); progress = True
        table = process_table()
        live = [table[pid] for run in runs for pid, identity in run["owned"].items()
                if identity_live(identity, table)]
        if not live and all(pid in reaped for pid in owned):
            break
        if time.monotonic() >= deadline_monotonic:
            break
        if not progress:
            time.sleep(.01)

    table = process_table()
    result["residual"] = [table[pid] for run in runs for pid, identity in run["owned"].items()
                          if identity_live(identity, table)]
    owned_pids = {pid for run in runs for pid in run["owned"]}
    for pid, item in table.items():
        if item["ppid"] != os.getpid() or pid in owned_pids:
            continue
        baseline = baseline_foreign.get(pid)
        if baseline and baseline["start_ticks"] == item["start_ticks"]:
            continue
        result["unknown_adopted"].append(item)
    if result["residual"]:
        note_failure("residual_processes", residual=result["residual"])
    if result["unknown_adopted"]:
        note_failure("unknown_adopted_children", children=result["unknown_adopted"])
    if any(not item["waited"] for item in result["direct_results"]):
        note_failure("direct_not_reaped")
    result["complete"] = not result["failures"]
    return result


def run_supervisor(
    repo: Path, output: Path, deadline_seconds: float,
    specs: list[dict[str, Any]] | None = None, *,
    term_grace_seconds: float = TERM_GRACE_SECONDS, require_overlap: bool = True,
    fault: Any = None,
) -> tuple[int, dict[str, Any]]:
    fault = fault or (lambda _point: None)
    repo = repo.resolve(strict=True); output = output.resolve()
    if output.exists():
        raise ValueError(f"output already exists: {output}")
    output.mkdir(mode=0o700, parents=True); os.chmod(output, 0o700)
    specs = product_specs(repo) if specs is None else specs
    if not specs or len({spec["name"] for spec in specs}) != len(specs):
        raise ValueError("spec names must be non-empty and unique")
    pins_before = repository_pins(repo); census_before = repository_census(repo)
    started = time.monotonic()
    # Cleanup receives its own bounded reserve after the monitor deadline.
    final_deadline = started + deadline_seconds + max(1.0, term_grace_seconds * 3)
    receipt: dict[str, Any] = {
        "schema": "podcast-desktop-preflight-supervisor/v1", "repo": str(repo),
        "output": str(output), "started_utc": utc_now(), "started_monotonic": started,
        "deadline_seconds": deadline_seconds, "subreaper": set_subreaper(), "groups": [],
        "snapshots": [], "cleanup": [], "repository_pins_before": pins_before,
        "repository_census_before": census_before,
    }
    runs: list[dict[str, Any]] = []
    baseline = {pid: item for pid, item in process_table().items() if item["ppid"] == os.getpid()}
    receipt["baseline_foreign_children"] = list(baseline.values())
    primary: dict[str, Any] | None = None
    secondary: list[dict[str, Any]] = []
    requested_signal: int | None = None
    overlap = timed_out = False

    def fail(kind: str, error: BaseException | None = None, **detail: Any) -> None:
        nonlocal primary
        item = {"kind": kind, **detail}
        if error is not None:
            item.update({"type": type(error).__name__, "error": str(error), "at": utc_now()})
        if primary is None:
            primary = item
        else:
            secondary.append(item)

    def notice(sig: int, _frame: Any) -> None:
        nonlocal requested_signal
        if requested_signal is None:
            requested_signal = sig

    old_handlers = {sig: signal.getsignal(sig) for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP)}
    for sig in old_handlers: signal.signal(sig, notice)
    try:
        try:
            for spec in specs:
                group_dir = output / spec["name"]; work = group_dir / "work"
                tmp = group_dir / "tmp"; runtime = group_dir / "output"
                for directory in (group_dir, work, tmp, runtime):
                    fault(f"mkdir:{spec['name']}:{directory.name}"); directory.mkdir(mode=0o700); os.chmod(directory, 0o700)
                stdout_path, stderr_path = group_dir / "stdout.bin", group_dir / "stderr.bin"
                env = os.environ.copy(); env.update({"TMPDIR": str(tmp), "TMP": str(tmp), "TEMP": str(tmp), "JCV_PREFLIGHT_OUTPUT": str(runtime)})
                fault(f"open:{spec['name']}"); out_handle, err_handle = stdout_path.open("xb"), stderr_path.open("xb")
                launched_utc, launched_mono = utc_now(), time.monotonic()
                try:
                    child = subprocess.Popen(list(spec["argv"]), cwd=spec.get("cwd", str(work)), env=env,
                                             stdin=subprocess.DEVNULL, stdout=out_handle, stderr=err_handle,
                                             start_new_session=True, shell=False)
                except BaseException as error:
                    out_handle.close(); err_handle.close(); fail("spawn", error, name=spec["name"]); break
                identity = proc_identity(child.pid)
                run = {"name": spec["name"], "argv": list(spec["argv"]), "cwd": spec.get("cwd", str(work)),
                       "work": str(work), "tmp": str(tmp), "runtime_output": str(runtime), "process": child,
                       "pid": child.pid, "pgid": child.pid, "sid": child.pid, "identity": identity or {},
                       "started_utc": launched_utc, "started_monotonic": launched_mono,
                       "owned": {child.pid: dict(identity)} if identity else {}, "provenance": [],
                       "stdout_path": stdout_path, "stderr_path": stderr_path,
                       "stdout_handle": out_handle, "stderr_handle": err_handle, "exit": None}
                runs.append(run)
                if not identity or identity["pgrp"] != child.pid or identity["session"] != child.pid:
                    fail("spawn", None, name=spec["name"], type="IdentityError", error="new session identity unavailable", at=utc_now()); break
            while runs and any(run["process"].poll() is None for run in runs):
                fault("monitor"); now = time.monotonic(); discover_owned(runs)
                fault("after_discover")
                snapshot = []
                for run in runs:
                    item = proc_identity(run["pid"])
                    if item:
                        item["name"] = run["name"]; item["start_matches"] = item["start_ticks"] == run["identity"].get("start_ticks"); snapshot.append(item)
                live = [item for item in snapshot if item["state"] != "Z" and item["start_matches"]]
                receipt["snapshots"].append({"utc": utc_now(), "monotonic": now, "processes": snapshot})
                overlap = overlap or len(live) >= 2
                if requested_signal is not None:
                    fail("signal", None, signal=signal.Signals(requested_signal).name, exit=128 + requested_signal); break
                if primary is not None: break
                if now - started >= deadline_seconds:
                    timed_out = True; fail("timeout", None, exit=124); break
                time.sleep(.02)
        except BaseException as error:
            fail("exception", error)
        finally:
            final = finalize_owned(runs, baseline, deadline_monotonic=final_deadline,
                                   term_grace_seconds=term_grace_seconds, fault=fault)
            receipt["finalizer"] = final; receipt["cleanup"] = final["actions"]
            receipt["adopted_reaps"] = final["adopted_reaps"]
            receipt["unknown_adopted"] = final["unknown_adopted"]

        # Result and evidence collection is per group and never abandoned by one stream failure.
        for run in runs:
            if run["exit"] != 0:
                fail("group", None, name=run["name"], exit=run["exit"])
        for run in runs:
            result = {key: value for key, value in run.items()
                      if key not in {"process", "stdout_handle", "stderr_handle", "stdout_path", "stderr_path", "owned"}}
            result["signal"] = -run["exit"] if isinstance(run["exit"], int) and run["exit"] < 0 else None
            for stream in ("stdout", "stderr"):
                try:
                    fault(f"raw:{run['name']}")
                    raw = raw_record(run[f"{stream}_path"]); result[stream] = raw
                    emit_raw(run["name"], stream, raw)
                except BaseException as error:
                    result[stream] = {"missing": True, "error": repr(error)}
                    fail("exception", error, phase="raw", name=run["name"], stream=stream)
            receipt["groups"].append(result)
        try:
            fault("pins_after"); pins_after = repository_pins(repo); census_after = repository_census(repo)
            receipt["repository_pins_after"] = pins_after; receipt["repository_pins_unchanged"] = pins_after == pins_before
            receipt["repository_census_after"] = census_after; receipt["repository_census_unchanged"] = census_after == census_before
            if pins_after != pins_before: fail("repository_pin_drift", None, before=pins_before, after=pins_after)
            if census_after != census_before: fail("shared_checkout_write", None, before=census_before, after=census_after)
        except BaseException as error:
            fail("exception", error, phase="pins_after")
    finally:
        for sig, handler in old_handlers.items(): signal.signal(sig, handler)

    receipt["overlap_proven"] = overlap; receipt["timed_out"] = timed_out
    receipt["requested_signal"] = signal.Signals(requested_signal).name if requested_signal else None
    receipt["spawn_failure"] = primary if primary and primary["kind"] == "spawn" else None
    cleanup_failures = list(receipt["finalizer"]["failures"])
    cleanup_failures += integrity_failures(receipt["groups"], len(specs), overlap, [], require_overlap=require_overlap)
    if cleanup_failures and primary is None: secondary.append({"kind": "incomplete_evidence"})
    receipt["primary_failure"] = primary; receipt["secondary_failures"] = secondary
    receipt["cleanup_failures"] = cleanup_failures
    if primary and primary.get("kind") in {"signal", "timeout", "group"} and isinstance(primary.get("exit"), int):
        exit_code = primary["exit"] or 1
    elif primary or secondary or cleanup_failures: exit_code = 1
    else: exit_code = 0
    receipt["exit"] = exit_code; receipt["finished_utc"] = utc_now(); receipt["finished_monotonic"] = time.monotonic()
    receipt_bytes = (json.dumps(receipt, indent=2, sort_keys=True, default=str) + "\n").encode()
    try:
        fault("receipt_write"); (output / "receipt.json").write_bytes(receipt_bytes)
    except BaseException as error:
        fail("exception", error, phase="receipt_write")
        if exit_code == 0:
            exit_code = 1
        receipt["primary_failure"] = primary; receipt["secondary_failures"] = secondary; receipt["exit"] = exit_code
        receipt_bytes = (json.dumps(receipt, indent=2, sort_keys=True, default=str) + "\n").encode()
    try:
        emit_record("receipt", "supervisor", bytes_record(receipt_bytes))
    except BaseException:
        # A broken stdout is itself incomplete; there is no alternate truthful log channel.
        return 1, receipt
    return exit_code, receipt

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
