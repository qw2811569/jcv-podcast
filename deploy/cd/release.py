#!/usr/bin/env python3
"""Immutable release manager & journaled Option 1 runtime projector for jcv-podcast (CD-4).

Compatible with `/usr/bin/python3 -I -B` (Python 3.9+ standard library only).

Option 1 invariants:
  - `releases/<sha>/` + `current` symlink form the immutable code store (verified by
    SHA256SUMS, zero symlinks, 5 releases retained).
  - Mutable runtime data (`podcast/epNN/**`, `podcast/data/**`, `.tmp/`, logs, locks,
    `deploy/runtime-external-inputs.json`, `.podcast-local.json`, `.git/`) stay in place
    under `<runtime_root>/` as real files/dirs — never moved, never symlinked.
  - `.host-runtime/bin/jcv-podcast-lane.sh` and LaunchAgent plists are never modified.
  - `activate` writes a `PREPARING` journal BEFORE creating `.qop28-maintenance`, waits
    fail-closed for lanes & locks, backs up every replaced/removed file (bytes+mode),
    switches strictly `code -> manifest -> pin (PODCAST_VM_MANIFEST_SHA256 line only) -> current`,
    and keeps `.qop28-maintenance` up on mid-mutation failure so lanes never run mixed builds.
  - `rollback` trusts ONLY `.cd-journal/`: pre-mutation (`PREPARING`/`MARKER_SET`/`BACKUP_DONE`/
    `ABORTED` or absent journal) touches zero live files and returns `NOTHING_TO_ROLL_BACK`;
    mutated transactions restore strictly from transaction backups without reading the broken
    release. Corrupt journals halt with `.qop28-maintenance` kept in place.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import shutil
import stat
import subprocess
import sys
import time

SHA40_RE = re.compile(r"^[0-9a-f]{40}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
MANIFEST_PIN_BYTES_RE = re.compile(rb"^([ \t]*(?:export[ \t]+)?PODCAST_VM_MANIFEST_SHA256=)([^\r\n]*)$")
CONFIG_PIN_BYTES_RE = re.compile(rb"^([ \t]*(?:export[ \t]+)?PODCAST_VM_CONFIG_SHA256=)([^\r\n]*)$")
PROD_RUNTIME_ROOT = "/Volumes/JCV-Projects/runtime/jcv-podcast"

SUPPORTED_LANES = (
    "postclose",
    "release",
    "mainline-deadline",
    "biaotai-preview",
    "recording-preflight",
)
LAUNCHD_LANE_JOBS = (
    "local.jcv.podcast.postclose",
    "local.jcv.podcast.release",
    "local.jcv.podcast.mainline-deadline",
    "local.jcv.podcast.biaotai-preview",
    "local.jcv.podcast.recording-preflight",
    "local.jcv.podcast.drive-receive",
)
LOCK_FILES = ("podcast/.tmp/post-close/producer.lock", "podcast/data/drive-receive.lock")
RELEASE_WRAPPER_FILES = (("deploy/cd/release.py", 0o755), ("deploy/runtime-external-inputs.json", 0o644))

HOST_CONFIG_FILENAME = ".cd-host-config.json"
RELEASE_MANIFEST_FILENAME = ".jcv-release-manifest.json"
JOURNAL_DIR_NAME = ".cd-journal"
MARKER_OWNER_TAG = "jcv-podcast-cd"
VM_MANIFEST_REL = "deploy/vm-runtime-manifest.json"
EXTERNAL_INPUTS_REL = "deploy/runtime-external-inputs.json"
DRIVE_CONTRACT_REL = "deploy/drive-candidate-runtime.production.json"
LOCAL_CONFIG_REL = ".podcast-local.json"
DEFAULT_HEALTHCHECK_TIMEOUT_SEC = 50.0
EXIT_BUSY = 75
PROD_ACTIVATE_LOCK_WAIT_SEC = 120.0
BUSY_ERROR_CODES = frozenset({"LANES_STILL_RUNNING", "RUNTIME_LOCK_BUSY", "MAINTENANCE_MARKER_ALREADY_PRESENT"})
FINAL_JOURNAL_STATES = frozenset({"COMPLETED", "ROLLED_BACK", "ABORTED"})
PRE_MUTATION_JOURNAL_STATES = frozenset({"PREPARING", "MARKER_SET", "BACKUP_DONE", "ABORTED", "ROLLED_BACK"})
MUTATED_JOURNAL_STATES = frozenset(
    {"CODE_PROJECTING", "CODE_PROJECTED", "MANIFEST_UPDATED", "PIN_UPDATED", "CURRENT_SWITCHED", "ROLLING_BACK", "FAILED", "COMPLETED"}
)
ALL_JOURNAL_STATES = PRE_MUTATION_JOURNAL_STATES | MUTATED_JOURNAL_STATES


class ReleaseError(RuntimeError):
    """Structured error raised during jcv-podcast CD lifecycle operations."""

    def __init__(self, code: str, detail: str = "", *, retryable_busy: bool = False) -> None:
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code = code
        self.detail = detail or code
        self.retryable_busy = bool(retryable_busy)


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while True:
            chunk = stream.read(65536)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _fsync_dir(dir_path: Path) -> None:
    try:
        fd = os.open(str(dir_path), os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(fd)
    except OSError:
        pass
    finally:
        os.close(fd)


def _atomic_write_bytes(path: Path, data: bytes, mode: int) -> None:
    if path.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"refusing to write through symlink: {path}")
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp")
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), mode)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(str(tmp), mode)
        os.replace(str(tmp), str(path))
        _fsync_dir(path.parent)
    finally:
        if tmp.exists() or tmp.is_symlink():
            try:
                tmp.unlink()
            except OSError:
                pass


def _atomic_write_json(path: Path, data: object, mode: int = 0o600) -> None:
    _atomic_write_bytes(path, (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8"), mode)


def _atomic_symlink(target_dir: Path, link_path: Path) -> None:
    if link_path.exists() and not link_path.is_symlink():
        raise ReleaseError("UNSAFE_LINK_TARGET", f"refusing to overwrite non-symlink path: {link_path}")
    if link_path.parent.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"link parent must not be a symlink: {link_path.parent}")
    link_path.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
    tmp = link_path.with_name(f".{link_path.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp")
    os.symlink(str(target_dir), str(tmp))
    try:
        os.replace(str(tmp), str(link_path))
        _fsync_dir(link_path.parent)
    finally:
        if tmp.is_symlink() or tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def _assert_regular_file(path: Path, label: str) -> None:
    if path.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"{label} must not be a symlink: {path}")
    if not path.is_file():
        raise ReleaseError("MISSING_FILE", f"missing {label}: {path}")


def _assert_real_dir(path: Path, label: str) -> None:
    if path.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"{label} must not be a symlink: {path}")
    if not path.is_dir():
        raise ReleaseError("MISSING_DIR", f"missing {label}: {path}")


def _assert_no_symlink_ancestors(target: Path, stop_at: Path) -> None:
    cur = target.parent
    while cur != stop_at and cur != cur.parent:
        if cur.is_symlink():
            raise ReleaseError("UNSAFE_SYMLINK", f"destination ancestor is a symlink: {cur}")
        cur = cur.parent


def _validate_rel_path(rel: str, label: str) -> None:
    if not isinstance(rel, str) or not rel or "\x00" in rel or "\\" in rel or rel.startswith("/") or any(p in ("", ".", "..") for p in rel.split("/")):
        raise ReleaseError("INVALID_REL_PATH", f"unsafe relative path in {label}: {rel!r}")


def _load_json_regular(path: Path, label: str, *, err_code: str = "INVALID_JSON") -> dict:
    try:
        _assert_regular_file(path, label)
        data = json.loads(path.read_text(encoding="utf-8"))
    except ReleaseError as exc:
        raise ReleaseError(err_code if err_code != "INVALID_JSON" else exc.code, exc.detail) from None
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        raise ReleaseError(err_code, f"{label} parse failed: {type(exc).__name__}: {exc}") from None
    if not isinstance(data, dict):
        raise ReleaseError(err_code, f"{label} root must be a JSON object")
    return data


def _load_host_config(runtime_root: Path) -> dict:
    cfg_path = runtime_root / HOST_CONFIG_FILENAME
    if not cfg_path.exists() and not cfg_path.is_symlink():
        return {}
    return _load_json_regular(cfg_path, HOST_CONFIG_FILENAME)


def _is_prod_runtime_root(runtime_root: Path) -> bool:
    try:
        return str(runtime_root.resolve()) == PROD_RUNTIME_ROOT
    except OSError:
        return str(runtime_root) == PROD_RUNTIME_ROOT


def _resolve_pin_file(runtime_root: Path, pin_file_arg: str | None) -> Path | None:
    if pin_file_arg:
        return Path(os.path.expanduser(pin_file_arg))
    raw = _load_host_config(runtime_root).get("pin_file")
    if isinstance(raw, str) and raw.strip():
        return Path(os.path.expanduser(raw.strip()))
    if _is_prod_runtime_root(runtime_root):
        return Path.home() / ".config" / "jcv-podcast" / "mac-pins.runtime-jcv-podcast.env"
    return None


def _resolve_maintenance_marker(runtime_root: Path, marker_arg: str | None) -> Path:
    if marker_arg:
        return Path(os.path.expanduser(marker_arg))
    raw = _load_host_config(runtime_root).get("maintenance_marker_file")
    if isinstance(raw, str) and raw.strip():
        return Path(os.path.expanduser(raw.strip()))
    if _is_prod_runtime_root(runtime_root):
        return Path.home() / ".config" / "jcv-podcast" / ".qop28-maintenance"
    return runtime_root / ".qop28-maintenance"


def _load_external_inputs(root: Path) -> set[str]:
    policy_path = root / EXTERNAL_INPUTS_REL
    if not policy_path.exists() and not policy_path.is_symlink():
        return set()
    paths = _load_json_regular(policy_path, EXTERNAL_INPUTS_REL).get("paths", [])
    if not isinstance(paths, list):
        raise ReleaseError("INVALID_EXTERNAL_INPUTS", "paths must be an array")
    for rel in paths:
        _validate_rel_path(rel, EXTERNAL_INPUTS_REL)
    return set(paths)


def _is_forbidden_projection_rel(rel: str, external_inputs: set[str]) -> bool:
    if rel in external_inputs or rel in (LOCAL_CONFIG_REL, ".git", HOST_CONFIG_FILENAME):
        return True
    parts = rel.split("/")
    if ".git" in parts or parts[0] in ("releases", ".tmp", "current", JOURNAL_DIR_NAME, ".qop28-maintenance", ".host-runtime"):
        return True
    return len(parts) >= 2 and parts[0] == "podcast" and (parts[1] in (".tmp", ".cache") or bool(re.fullmatch(r"ep[0-9]+", parts[1])))


def _load_vm_manifest(root: Path, *, check_hashes: bool = True) -> tuple[dict, dict[str, str]]:
    manifest = _load_json_regular(root / VM_MANIFEST_REL, VM_MANIFEST_REL)
    if manifest.get("schema") != "podcast-vm-runtime/v1":
        raise ReleaseError("VM_RUNTIME_MANIFEST_INVALID", f"unexpected schema: {manifest.get('schema')!r}")
    rows = manifest.get("files")
    if not isinstance(rows, list) or not rows:
        raise ReleaseError("VM_RUNTIME_MANIFEST_INVALID", "files array must be non-empty")
    file_map: dict[str, str] = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ReleaseError("VM_RUNTIME_MANIFEST_INVALID", "manifest row must be an object")
        rel, sha = row.get("path"), row.get("sha256")
        _validate_rel_path(rel, VM_MANIFEST_REL)
        if not isinstance(sha, str) or not SHA256_RE.fullmatch(sha) or rel in file_map:
            raise ReleaseError("VM_RUNTIME_MANIFEST_INVALID", f"invalid or duplicate entry for {rel!r}")
        file_map[rel] = sha
        if check_hashes:
            fpath = root / rel
            _assert_regular_file(fpath, f"manifest file {rel}")
            actual = _file_sha256(fpath)
            if actual != sha:
                raise ReleaseError("VM_RUNTIME_SOURCE_CHANGED", f"{rel} hash mismatch ({sha[:12]} != {actual[:12]})")
    return manifest, file_map


def _assert_manifest_boundary(manifest_map: dict[str, str], external_inputs: set[str]) -> None:
    forbidden = [rel for rel in sorted(manifest_map) if _is_forbidden_projection_rel(rel, external_inputs)]
    if forbidden:
        raise ReleaseError("MANIFEST_POLICY_OVERLAP", f"forbidden manifest path(s): {', '.join(forbidden[:5])}")


def _validate_python_syntax(path: Path, label: str) -> None:
    _assert_regular_file(path, label)
    try:
        compile(path.read_text(encoding="utf-8"), str(path), "exec")
    except (OSError, UnicodeDecodeError, SyntaxError) as exc:
        raise ReleaseError("SYNTAX_CHECK_FAILED", f"{label}: {type(exc).__name__}: {exc}") from None


def _validate_bash_syntax(path: Path, label: str, timeout_sec: float = 5.0) -> None:
    _assert_regular_file(path, label)
    try:
        proc = subprocess.run(["/bin/bash", "-n", str(path)], capture_output=True, text=True, timeout=timeout_sec, check=False)
    except subprocess.TimeoutExpired:
        raise ReleaseError("SHELL_SYNTAX_TIMEOUT", f"{label} timed out after {timeout_sec:.1f}s") from None
    if proc.returncode != 0:
        raise ReleaseError("SHELL_SYNTAX_FAILED", f"{label}: {proc.stderr.strip()[:300]}")


def _strip_optional_quotes_bytes(raw: bytes) -> tuple[bytes, bytes]:
    val = raw.strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0:1] in (b'"', b"'"):
        return val[1:-1], val[0:1]
    return val, b""


def _read_pin_sha(pin_path: Path, key: str, pattern: re.Pattern[bytes], label: str) -> str:
    """Read ONLY `key` from `pin_path` (bytes mode). Never inspect or print values or other lines."""
    _assert_regular_file(pin_path, label)
    try:
        fd = os.open(str(pin_path), os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        with os.fdopen(fd, "rb") as stream:
            lines = stream.read().splitlines()
    except OSError as exc:
        raise ReleaseError("PIN_READ_FAILED", f"cannot read {label}: {type(exc).__name__}") from None

    found: str | None = None
    for raw_line in lines:
        m = pattern.match(raw_line)
        if not m:
            continue
        if found is not None:
            raise ReleaseError("PIN_DUPLICATE_KEY", f"duplicate {key} in {label}")
        val_b, _ = _strip_optional_quotes_bytes(m.group(2))
        try:
            val = val_b.decode("ascii")
        except UnicodeDecodeError:
            raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", f"invalid {key} in {label}") from None
        if not SHA256_RE.fullmatch(val):
            raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", f"invalid {key} in {label}")
        found = val
    if found is None:
        raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", f"{key} missing in {label}")
    return found


def _read_manifest_pin_sha(pin_path: Path, label: str) -> str:
    return _read_pin_sha(pin_path, "PODCAST_VM_MANIFEST_SHA256", MANIFEST_PIN_BYTES_RE, label)


def _read_config_pin_sha(pin_path: Path, label: str) -> str:
    return _read_pin_sha(pin_path, "PODCAST_VM_CONFIG_SHA256", CONFIG_PIN_BYTES_RE, label)


def _prepare_manifest_pin_update(pin_path: Path, new_manifest_sha: str) -> tuple[bytes, int, str]:
    """Update ONLY `PODCAST_VM_MANIFEST_SHA256` line on raw bytes, preserving CRLF/LF and all other lines untouched."""
    if not SHA256_RE.fullmatch(new_manifest_sha):
        raise ReleaseError("PIN_INVALID_VALUE", "new manifest sha must be 64-char hex")
    _assert_regular_file(pin_path, "external pin file")
    mode = os.stat(str(pin_path)).st_mode & 0o777
    try:
        fd = os.open(str(pin_path), os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        with os.fdopen(fd, "rb") as stream:
            lines = stream.read().splitlines(keepends=True)
    except OSError as exc:
        raise ReleaseError("PIN_READ_FAILED", f"cannot read external pin file: {type(exc).__name__}") from None

    old_manifest_sha: str | None = None
    new_b = new_manifest_sha.encode("ascii")
    out_lines: list[bytes] = []
    for raw_line in lines:
        stripped = raw_line.rstrip(b"\r\n")
        ending = raw_line[len(stripped):]
        m = MANIFEST_PIN_BYTES_RE.match(stripped)
        if m:
            if old_manifest_sha is not None:
                raise ReleaseError("PIN_DUPLICATE_KEY", "duplicate PODCAST_VM_MANIFEST_SHA256 in external pin file")
            old_b, quote = _strip_optional_quotes_bytes(m.group(2))
            try:
                old_val = old_b.decode("ascii")
            except UnicodeDecodeError:
                raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", "invalid existing PODCAST_VM_MANIFEST_SHA256") from None
            if not SHA256_RE.fullmatch(old_val):
                raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", "invalid existing PODCAST_VM_MANIFEST_SHA256")
            old_manifest_sha = old_val
            out_lines.append(m.group(1) + quote + new_b + quote + ending)
        else:
            out_lines.append(raw_line)
    if old_manifest_sha is None:
        raise ReleaseError("PIN_KEY_MISSING", "external pin file missing PODCAST_VM_MANIFEST_SHA256")
    return b"".join(out_lines), mode, old_manifest_sha


def _marker_payload(tx_id: str, phase: str, target_sha: str) -> bytes:
    return (
        json.dumps(
            {
                "schema": "jcv.cd-maintenance-marker/v1",
                "owned_by": MARKER_OWNER_TAG,
                "tx_id": tx_id,
                "phase": phase,
                "target_sha": target_sha,
                "pid": os.getpid(),
                "created_at_utc": _utc_iso(),
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    ).encode("utf-8")


def _acquire_maintenance_marker(marker_path: Path, tx_id: str, phase: str, target_sha: str) -> None:
    if marker_path.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"maintenance marker must not be a symlink: {marker_path}")
    marker_path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = marker_path.with_name(f".{marker_path.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp")
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(_marker_payload(tx_id, phase, target_sha))
            stream.flush()
            os.fsync(stream.fileno())
        try:
            os.link(str(tmp), str(marker_path))
        except OSError as exc:
            if exc.errno == errno.EEXIST:
                raise ReleaseError("MAINTENANCE_MARKER_ALREADY_PRESENT", f"maintenance marker already exists: {marker_path}") from None
            raise ReleaseError("MARKER_WRITE_FAILED", f"cannot link marker {marker_path}: {type(exc).__name__}") from None
        _fsync_dir(marker_path.parent)
    finally:
        if tmp.exists() or tmp.is_symlink():
            tmp.unlink(missing_ok=True)


def _read_owned_marker(marker_path: Path) -> dict | None:
    if marker_path.is_symlink() or not marker_path.is_file():
        return None
    try:
        data = json.loads(marker_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("owned_by") != MARKER_OWNER_TAG:
        return None
    return data


def _pid_dead_or_self(pid: object) -> bool:
    if not isinstance(pid, int) or pid <= 0:
        return True
    if pid == os.getpid():
        return True
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    except PermissionError:
        return False
    except OSError:
        return False
    return False


def _release_owned_maintenance_marker(marker_path: Path | None, *, expected_tx_id: str | None = None, require_dead_or_self: bool = False) -> bool:
    if marker_path is None:
        return False
    data = _read_owned_marker(marker_path)
    if data is None:
        return False
    if expected_tx_id is not None and data.get("tx_id") != expected_tx_id:
        return False
    if require_dead_or_self and not _pid_dead_or_self(data.get("pid")):
        return False
    try:
        marker_path.unlink()
        _fsync_dir(marker_path.parent)
        return True
    except OSError:
        return False


def _running_podcast_lanes(runtime_root: Path, host_cfg: dict, launchd_probe=None) -> list[str]:
    if _is_prod_runtime_root(runtime_root) and host_cfg.get("skip_launchd_check") is True:
        raise ReleaseError("SKIP_LAUNCHD_FORBIDDEN", "skip_launchd_check is forbidden on production runtime root")
    if launchd_probe is not None:
        return list(launchd_probe())
    if host_cfg.get("skip_launchd_check") is True and not _is_prod_runtime_root(runtime_root):
        return []
    uid = os.getuid()
    busy: list[str] = []
    for label in LAUNCHD_LANE_JOBS:
        try:
            proc = subprocess.run(["/bin/launchctl", "print", f"gui/{uid}/{label}"], capture_output=True, text=True, timeout=3, check=False)
        except (OSError, subprocess.TimeoutExpired):
            busy.append(f"{label}(probe-error)")
            continue
        if proc.returncode != 0 or not re.search(r"\bstate\s*=\s*not running\b", proc.stdout):
            busy.append(label)
    return busy


def _wait_lanes_and_acquire_locks(runtime_root: Path, host_cfg: dict, *, wait_sec: float, launchd_probe=None) -> list[int]:
    deadline = time.monotonic() + max(0.0, float(wait_sec))
    while True:
        running = _running_podcast_lanes(runtime_root, host_cfg, launchd_probe=launchd_probe)
        if running:
            if time.monotonic() >= deadline:
                raise ReleaseError("LANES_STILL_RUNNING", f"podcast lane(s) busy or unknown: {', '.join(running)}")
            time.sleep(0.15)
            continue
        fds: list[int] = []
        busy_lock: str | None = None
        try:
            for rel_lock in LOCK_FILES:
                lock_path = runtime_root / rel_lock
                if lock_path.is_symlink() or (lock_path.exists() and not lock_path.is_file()):
                    raise ReleaseError("UNSAFE_LOCK_PATH", f"lock path is symlink or non-file: {rel_lock}")
                _assert_no_symlink_ancestors(lock_path, runtime_root)
                lock_path.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
                fd = os.open(str(lock_path), os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0), 0o600)
                try:
                    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    os.close(fd)
                    busy_lock = rel_lock
                    break
                fds.append(fd)
            if busy_lock is None:
                post_running = _running_podcast_lanes(runtime_root, host_cfg, launchd_probe=launchd_probe)
                if not post_running:
                    return fds
                running = post_running
        except BaseException:
            _release_runtime_locks(fds)
            raise
        _release_runtime_locks(fds)
        if time.monotonic() >= deadline:
            if busy_lock is not None:
                raise ReleaseError("RUNTIME_LOCK_BUSY", f"runtime lock held: {busy_lock}")
            raise ReleaseError("LANES_STILL_RUNNING", f"podcast lane(s) busy or unknown: {', '.join(running)}")
        time.sleep(0.15)


def _release_runtime_locks(fds: list[int]) -> None:
    for fd in fds:
        try:
            fcntl.flock(fd, fcntl.LOCK_UN)
        except OSError:
            pass
        try:
            os.close(fd)
        except OSError:
            pass


def _busy_runtime_locks(runtime_root: Path) -> list[str]:
    """Read-only probe of runtime lock files without creating or modifying them."""
    busy: list[str] = []
    for rel_lock in LOCK_FILES:
        lock_path = runtime_root / rel_lock
        if lock_path.is_symlink() or (lock_path.exists() and not lock_path.is_file()):
            raise ReleaseError("UNSAFE_LOCK_PATH", f"lock path is symlink or non-file: {rel_lock}")
        if not lock_path.exists():
            continue
        try:
            fd = os.open(str(lock_path), os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        except OSError:
            busy.append(rel_lock)
            continue
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(fd, fcntl.LOCK_UN)
        except OSError:
            busy.append(rel_lock)
        finally:
            os.close(fd)
    return busy


def verify_release_dir(release_dir: Path) -> tuple[bool, str, list[str]]:
    """Verify SHA256SUMS, immutable manifest, and zero symlinks inside `release_dir`."""
    try:
        _assert_real_dir(release_dir, "release_dir")
        sums_path = release_dir / "SHA256SUMS"
        _assert_regular_file(sums_path, "SHA256SUMS")
        lines = sums_path.read_text(encoding="utf-8").splitlines()
    except (ReleaseError, OSError, UnicodeDecodeError) as exc:
        return False, getattr(exc, "detail", f"unreadable SHA256SUMS: {type(exc).__name__}"), []

    expected: dict[str, str] = {}
    for idx, line in enumerate(lines, 1):
        if not line.strip():
            continue
        parts = line.split("  ", 1)
        if len(parts) != 2 or not SHA256_RE.fullmatch(parts[0]) or parts[1] in expected:
            return False, f"invalid or duplicate SHA256SUMS line {idx}", []
        expected[parts[1]] = parts[0]
    if not expected:
        return False, "SHA256SUMS has no entries", []

    release_real = release_dir.resolve()
    for rel, exp_hash in expected.items():
        try:
            _validate_rel_path(rel, "SHA256SUMS")
            target = release_dir / rel
            _assert_regular_file(target, f"release file {rel}")
        except ReleaseError as exc:
            return False, exc.detail, []
        if not target.resolve().is_relative_to(release_real):
            return False, f"path escapes release_dir: {rel}", []
        if _file_sha256(target) != exp_hash:
            return False, f"checksum mismatch: {rel}", []

    try:
        _, manifest_map = _load_vm_manifest(release_dir, check_hashes=True)
        _assert_manifest_boundary(manifest_map, _load_external_inputs(release_dir))
    except ReleaseError as exc:
        return False, exc.detail, []

    actual_regular: set[str] = set()
    for root_str, dirs, filenames in os.walk(str(release_dir), followlinks=False):
        root_p = Path(root_str)
        if ".git" in dirs or ".git" in filenames:
            return False, f".git forbidden inside release: {release_dir}", []
        for dname in dirs:
            if (root_p / dname).is_symlink():
                return False, f"symlink dir forbidden: {(root_p / dname).relative_to(release_dir).as_posix()}", []
        for fname in filenames:
            fpath = root_p / fname
            rel_f = fpath.relative_to(release_dir).as_posix()
            if fpath.is_symlink():
                return False, f"symlink file forbidden: {rel_f}", []
            if rel_f != "SHA256SUMS":
                actual_regular.add(rel_f)

    unexpected = sorted(actual_regular - set(expected))
    if unexpected:
        return False, f"unexpected release file(s): {', '.join(unexpected[:5])}", []
    return True, "ok", sorted(expected)


def _active_release_from_link(link_path: Path, runtime_root: Path) -> tuple[str, Path]:
    if not link_path.is_symlink():
        raise ReleaseError("UNMIGRATED_RUNTIME_ROOT", f"current link missing or not a symlink: {link_path}")
    raw_target = os.readlink(str(link_path))
    target = (link_path.parent / raw_target).resolve() if not Path(raw_target).is_absolute() else Path(os.path.realpath(raw_target))
    releases_real = (runtime_root / "releases").resolve()
    if target.parent != releases_real or not SHA40_RE.fullmatch(target.name):
        raise ReleaseError("UNMIGRATED_RUNTIME_ROOT", f"current symlink must point to releases/<40-hex>: {target}")
    _assert_real_dir(target, "active release directory")
    return target.name, target


def _verify_live_parity(runtime_root: Path, release_dir: Path, pin_file: Path | None) -> tuple[str, str]:
    """Assert live manifest files, `vm-runtime-manifest.json`, `runtime-external-inputs.json` (bytes + mode), and pin match."""
    for policy_rel in (VM_MANIFEST_REL, EXTERNAL_INPUTS_REL):
        rel_f, live_f = release_dir / policy_rel, runtime_root / policy_rel
        _assert_regular_file(rel_f, f"release {policy_rel}")
        _assert_regular_file(live_f, f"live {policy_rel}")
        if live_f.read_bytes() != rel_f.read_bytes():
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"live {policy_rel} differs from release {release_dir.name[:12]}")
        if stat.S_IMODE(live_f.stat().st_mode) != stat.S_IMODE(rel_f.stat().st_mode):
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"live {policy_rel} mode differs from release")

    _, manifest_map = _load_vm_manifest(release_dir, check_hashes=True)
    for rel, expected_sha in manifest_map.items():
        rel_file, live_file = release_dir / rel, runtime_root / rel
        if live_file.is_symlink() or not live_file.is_file():
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"live file missing or symlinked: {rel}")
        actual_sha = _file_sha256(live_file)
        if actual_sha != expected_sha:
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"live drift at {rel} ({expected_sha[:12]} != {actual_sha[:12]})")
        if stat.S_IMODE(live_file.stat().st_mode) != stat.S_IMODE(rel_file.stat().st_mode):
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"live mode drift at {rel}")

    rel_meta = _load_json_regular(release_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
    manifest_sha = hashlib.sha256((release_dir / VM_MANIFEST_REL).read_bytes()).hexdigest()
    config_sha = _file_sha256(runtime_root / LOCAL_CONFIG_REL)
    if rel_meta.get("vm_runtime_manifest_sha256") != manifest_sha or rel_meta.get("vm_config_sha256") != config_sha:
        raise ReleaseError("RELEASE_PIN_MISMATCH", "release metadata sha mismatch against manifest or .podcast-local.json")
    if pin_file is not None and _read_manifest_pin_sha(pin_file, "external pin file") != manifest_sha:
        raise ReleaseError("EXTERNAL_PIN_MISMATCH", "external PODCAST_VM_MANIFEST_SHA256 does not match release")
    return manifest_sha, config_sha


def _journal_root(runtime_root: Path) -> Path:
    return runtime_root / JOURNAL_DIR_NAME


def _load_latest_journal_strict(runtime_root: Path) -> tuple[dict | None, Path | None]:
    """Load and schema-validate the latest journal. Raises CORRUPT_JOURNAL on unreadable/malformed state."""
    latest_path = _journal_root(runtime_root) / "latest.json"
    if not latest_path.exists() and not latest_path.is_symlink():
        return None, None
    latest = _load_json_regular(latest_path, f"{JOURNAL_DIR_NAME}/latest.json", err_code="CORRUPT_JOURNAL")
    tx_id = latest.get("tx_id")
    if not isinstance(tx_id, str) or not re.fullmatch(r"[A-Za-z0-9._-]+", tx_id):
        raise ReleaseError("CORRUPT_JOURNAL", f"invalid tx_id in latest.json: {tx_id!r}")
    jpath = _journal_root(runtime_root) / f"tx-{tx_id}" / "journal.json"
    journal = _load_json_regular(jpath, f"{JOURNAL_DIR_NAME}/tx-{tx_id}/journal.json", err_code="CORRUPT_JOURNAL")
    st, mut = journal.get("state"), journal.get("mutated")
    valid_combo = (st in PRE_MUTATION_JOURNAL_STATES and mut is False) or (st in MUTATED_JOURNAL_STATES and mut is True)
    if journal.get("schema") != "jcv.cd-journal/v1" or journal.get("tx_id") != tx_id or not valid_combo:
        raise ReleaseError("CORRUPT_JOURNAL", f"malformed or inconsistent journal fields in tx-{tx_id} (state={st!r}, mutated={mut!r})")
    return journal, jpath


def _check_no_incomplete_journal(runtime_root: Path) -> None:
    journal, _ = _load_latest_journal_strict(runtime_root)
    if journal is not None and journal.get("state") not in FINAL_JOURNAL_STATES:
        raise ReleaseError(
            "INCOMPLETE_TRANSACTION_PRESENT",
            f"incomplete CD journal tx={journal.get('tx_id')} state={journal.get('state')} (mutated={journal.get('mutated')}); run rollback first",
        )


def _prune_old_journals(runtime_root: Path, keep: int = 5) -> None:
    jroot = _journal_root(runtime_root)
    if not jroot.is_dir():
        return
    tx_dirs = sorted(
        ((e.stat().st_mtime, e.name, e) for e in jroot.iterdir() if not e.is_symlink() and e.is_dir() and e.name.startswith("tx-")),
        key=lambda item: (-item[0], item[1]),
    )
    for _, _, dir_path in tx_dirs[max(1, keep):]:
        shutil.rmtree(str(dir_path), ignore_errors=True)


def _backup_live_file(runtime_root: Path, rel: str, backup_dir: Path, idx: int, *, allow_missing: bool = False) -> dict:
    live_f = runtime_root / rel
    if live_f.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"refusing to back up symlinked live file: {rel}")
    if not live_f.exists():
        if allow_missing:
            return {"rel": rel, "existed": False}
        raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"expected live file missing before switch: {rel}")
    if not live_f.is_file():
        raise ReleaseError("UNSAFE_DESTINATION", f"live path is not a regular file: {rel}")
    data = live_f.read_bytes()
    bk_name = f"b{idx:04d}.bin"
    _atomic_write_bytes(backup_dir / bk_name, data, 0o600)
    return {"rel": rel, "existed": True, "backup_file": bk_name, "mode": os.stat(str(live_f)).st_mode & 0o777, "sha256": hashlib.sha256(data).hexdigest()}


def _verify_backup_entry(backup_dir: Path, entry: object) -> bytes | None:
    if not isinstance(entry, dict) or entry.get("existed") is False:
        return None
    rel = entry.get("rel")
    bk_file = entry.get("backup_file")
    exp_sha = entry.get("sha256")
    mode = entry.get("mode")
    if not isinstance(rel, str) or not isinstance(bk_file, str) or not isinstance(exp_sha, str) or not isinstance(mode, int):
        raise ReleaseError("CORRUPT_JOURNAL", f"invalid backup entry metadata: {entry!r}")
    _validate_rel_path(rel, "journal backup rel")
    bk_path = backup_dir / bk_file
    _assert_regular_file(bk_path, f"backup file {bk_file}")
    data = bk_path.read_bytes()
    if hashlib.sha256(data).hexdigest() != exp_sha:
        raise ReleaseError("BACKUP_CORRUPT", f"backup checksum mismatch for {rel}")
    return data


def cmd_preflight(
    source_dir: Path, runtime_root: Path, *,
    prev_sha: str = "",
    pin_file_arg: str | None = None,
    maintenance_marker_arg: str | None = None,
    require_migrated: bool = True,
    allow_maintenance_marker: bool = False,
    launchd_probe=None,
) -> dict:
    if sys.version_info < (3, 9):
        raise ReleaseError("UNSUPPORTED_PYTHON", f"Python 3.9+ required, got {sys.version.split()[0]}")
    _assert_real_dir(source_dir, "source_dir")
    _assert_real_dir(runtime_root, "runtime_root")

    marker_path = _resolve_maintenance_marker(runtime_root, maintenance_marker_arg)
    if not allow_maintenance_marker and (marker_path.exists() or marker_path.is_symlink()):
        raise ReleaseError("MAINTENANCE_MARKER_ALREADY_PRESENT", f"maintenance marker present: {marker_path}", retryable_busy=True)
    _check_no_incomplete_journal(runtime_root)
    if not allow_maintenance_marker:
        running = _running_podcast_lanes(runtime_root, _load_host_config(runtime_root), launchd_probe=launchd_probe)
        if running:
            raise ReleaseError("LANES_STILL_RUNNING", f"podcast lane(s) busy or unknown: {', '.join(running)}", retryable_busy=True)
        busy_locks = _busy_runtime_locks(runtime_root)
        if busy_locks:
            raise ReleaseError("RUNTIME_LOCK_BUSY", f"runtime lock held: {', '.join(busy_locks)}", retryable_busy=True)

    _, manifest_map = _load_vm_manifest(source_dir, check_hashes=True)
    _assert_manifest_boundary(manifest_map, _load_external_inputs(source_dir))
    for rel, _ in RELEASE_WRAPPER_FILES:
        _assert_regular_file(source_dir / rel, f"source {rel}")
    _validate_python_syntax(source_dir / "deploy/cd/release.py", "source deploy/cd/release.py")
    _validate_python_syntax(source_dir / "podcast/tools/run-drive-receive-tick.py", "source run-drive-receive-tick.py")
    _validate_bash_syntax(source_dir / "podcast/tools/post-close-trigger.sh", "source post-close-trigger.sh")
    _validate_bash_syntax(source_dir / "podcast/tools/podcast-release-trigger.sh", "source podcast-release-trigger.sh")

    local_cfg = _load_json_regular(runtime_root / LOCAL_CONFIG_REL, f"live {LOCAL_CONFIG_REL}")
    if local_cfg.get("mode") != "production-vm":
        raise ReleaseError("VM_RUNTIME_MODE_MISMATCH", f"expected production-vm, got {local_cfg.get('mode')!r}")

    pin_file = _resolve_pin_file(runtime_root, pin_file_arg)
    active_sha: str | None = None
    if require_migrated:
        active_sha, active_dir = _active_release_from_link(runtime_root / "current", runtime_root)
        if prev_sha and active_sha != prev_sha:
            raise ReleaseError("LIVE_SHA_MISMATCH_PREV_SHA", f"live current is {active_sha}, expected prev_sha {prev_sha}")
        rel_meta = _load_json_regular(active_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
        if rel_meta.get("sha") != active_sha:
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"{RELEASE_MANIFEST_FILENAME} sha mismatch")
        ok, err, _ = verify_release_dir(active_dir)
        if not ok:
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", err)
        _verify_live_parity(runtime_root, active_dir, pin_file)

    try:
        pin = runpy.run_path(str(source_dir / "podcast/tools/lib/pinned_python.py"))
        tls_err, tls_retry = pin["check_pinned_python_tls"](source_dir, "formal-root")
    except (ImportError, OSError, SyntaxError) as exc:
        tls_err, tls_retry = f"憑證檢查沒跑起來：{exc}", False
    if tls_err:
        raise ReleaseError("PINNED_PYTHON_TLS_FAILED", tls_err, retryable_busy=tls_retry)
    return {"ok": True, "phase": "preflight", "python": sys.version.split()[0], "active_sha": active_sha, "manifest_files": len(manifest_map)}


def _render_drive_contract(contract_bytes: bytes, runtime_root: Path, host_cfg: dict) -> bytes:
    override = host_cfg.get("drive_candidate_runtime_override")
    if not isinstance(override, dict) or not override:
        return contract_bytes
    doc = json.loads(contract_bytes.decode("utf-8"))
    for key in ("host", "identity", "node_binary", "podcast_dir", "candidate_root", "received_root", "state_root", "lock_path"):
        if key in override:
            doc[key] = override[key]
    if "podcast_dir" not in override:
        doc["podcast_dir"] = str(runtime_root.resolve() / "podcast")
    return (json.dumps(doc, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def cmd_prepare(source_dir: Path, runtime_root: Path, release_dir: Path, sha: str, *, repo: str = "qw2811569/jcv-podcast", branch: str = "release/p3-drive-flow-v3", component: str = "podcast-runtime") -> dict:
    if not SHA40_RE.fullmatch(sha):
        raise ReleaseError("INVALID_SHA", f"sha must be 40-char hex, got {sha!r}")
    _assert_real_dir(source_dir, "source_dir")
    _assert_real_dir(runtime_root, "runtime_root")
    if release_dir.is_symlink() or release_dir.exists():
        raise ReleaseError("RELEASE_EXISTS", f"immutable release_dir already exists: {release_dir}")
    if release_dir.parent.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"releases parent must not be a symlink: {release_dir.parent}")
    release_dir.parent.mkdir(parents=True, exist_ok=True, mode=0o755)

    manifest_doc, manifest_map = _load_vm_manifest(source_dir, check_hashes=True)
    _assert_manifest_boundary(manifest_map, _load_external_inputs(source_dir))
    host_cfg = _load_host_config(runtime_root)
    local_cfg_src = runtime_root / LOCAL_CONFIG_REL
    if _load_json_regular(local_cfg_src, LOCAL_CONFIG_REL).get("mode") != "production-vm":
        raise ReleaseError("VM_RUNTIME_MODE_MISMATCH", "expected production-vm")
    config_sha = _file_sha256(local_cfg_src)

    staging_dir = release_dir.parent / f".staging-{sha[:12]}-{os.getpid()}-{secrets.token_hex(4)}"
    staging_dir.mkdir(parents=False, exist_ok=False, mode=0o755)
    try:
        for rel in sorted(manifest_map):
            src_f, dst_f = source_dir / rel, staging_dir / rel
            dst_f.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
            shutil.copyfile(str(src_f), str(dst_f))
            os.chmod(str(dst_f), 0o755 if (os.stat(str(src_f)).st_mode & 0o111) else 0o644)
        for rel, mode in RELEASE_WRAPPER_FILES:
            src_f, dst_f = source_dir / rel, staging_dir / rel
            _assert_regular_file(src_f, f"source {rel}")
            dst_f.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
            shutil.copyfile(str(src_f), str(dst_f))
            os.chmod(str(dst_f), mode)

        contract_dst = staging_dir / DRIVE_CONTRACT_REL
        if contract_dst.exists():
            orig_c = contract_dst.read_bytes()
            rend_c = _render_drive_contract(orig_c, runtime_root, host_cfg)
            if rend_c != orig_c:
                _atomic_write_bytes(contract_dst, rend_c, 0o644)

        new_rows = [{"path": row["path"], "sha256": _file_sha256(staging_dir / row["path"])} for row in manifest_doc["files"]]
        src_manifest_bytes = (source_dir / VM_MANIFEST_REL).read_bytes()
        if new_rows == manifest_doc["files"]:
            manifest_bytes = src_manifest_bytes
        else:
            new_manifest = dict(manifest_doc)
            new_manifest["files"] = new_rows
            manifest_bytes = (json.dumps(new_manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        _atomic_write_bytes(staging_dir / VM_MANIFEST_REL, manifest_bytes, 0o644)

        manifest_sha = hashlib.sha256(manifest_bytes).hexdigest()
        _atomic_write_json(
            staging_dir / RELEASE_MANIFEST_FILENAME,
            {"schema": "jcv.release-manifest/v1", "repo": repo, "release_branch": branch, "component": component, "sha": sha, "vm_runtime_manifest_sha256": manifest_sha, "vm_config_sha256": config_sha},
            mode=0o644,
        )

        regular_files = sorted(
            Path(r) / fn
            for r, _, fnames in os.walk(str(staging_dir), followlinks=False)
            for fn in fnames
            if (Path(r) / fn).relative_to(staging_dir).as_posix() != "SHA256SUMS"
        )
        sum_lines = [f"{_file_sha256(fp)}  {fp.relative_to(staging_dir).as_posix()}" for fp in regular_files]
        _atomic_write_bytes(staging_dir / "SHA256SUMS", ("\n".join(sum_lines) + "\n").encode("utf-8"), 0o644)
        ok, err, _ = verify_release_dir(staging_dir)
        if not ok:
            raise ReleaseError("STAGING_VERIFY_FAILED", err)
        os.chmod(str(staging_dir), 0o755)
        os.rename(str(staging_dir), str(release_dir))
        _fsync_dir(release_dir.parent)
    except BaseException:
        shutil.rmtree(str(staging_dir), ignore_errors=True)
        raise
    return {"ok": True, "phase": "prepare", "sha": sha, "release_dir": str(release_dir), "vm_runtime_manifest_sha256": manifest_sha, "vm_config_sha256": config_sha, "regular_files": len(regular_files)}


def _default_lock_wait_sec(runtime_root: Path, host_cfg: dict, arg_wait: float | None, *, minimum: float = 0.0, prod_default: float = 10.0) -> float:
    if arg_wait is not None:
        return max(minimum, float(arg_wait))
    if host_cfg.get("lock_wait_sec") is not None:
        return max(minimum, float(host_cfg["lock_wait_sec"]))
    return max(minimum, float(prod_default) if _is_prod_runtime_root(runtime_root) else 0.0)


def cmd_activate(
    runtime_root: Path,
    target_dir: Path,
    link_path: Path,
    *,
    prev_sha: str = "",
    pin_file_arg: str | None = None,
    maintenance_marker_arg: str | None = None,
    lock_wait_sec: float | None = None,
    launchd_probe=None,
) -> dict:
    """Journal-first Option 1 switch: PREPARING journal -> verify target -> marker -> wait/locks -> verify live -> backups -> code -> manifest -> pin -> current."""
    _assert_real_dir(runtime_root, "runtime_root")
    _check_no_incomplete_journal(runtime_root)
    host_cfg = _load_host_config(runtime_root)
    marker_path = _resolve_maintenance_marker(runtime_root, maintenance_marker_arg)

    # Step 0: Write PREPARING journal BEFORE any target validation or marker placement so any early reject leaves ABORTED (never an old COMPLETED tx).
    tx_id = f"{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}-{os.getpid()}-{secrets.token_hex(4)}"
    tx_dir = _journal_root(runtime_root) / f"tx-{tx_id}"
    backup_dir = tx_dir / "backups"
    backup_dir.mkdir(parents=True, exist_ok=False, mode=0o700)
    journal_path = tx_dir / "journal.json"
    journal = {
        "schema": "jcv.cd-journal/v1",
        "tx_id": tx_id,
        "phase": "activate",
        "state": "PREPARING",
        "mutated": False,
        "pid": os.getpid(),
        "marker_path": str(marker_path),
        "marker_owned": False,
        "from_sha": None,
        "from_release_dir": None,
        "target_sha": target_dir.name if SHA40_RE.fullmatch(target_dir.name) else None,
        "target_release_dir": str(target_dir),
        "added_files": [],
        "replaced_files": [],
        "removed_files": [],
        "manifest_backup": None,
        "external_inputs_backup": None,
        "pin_file": None,
        "prev_manifest_pin_sha256": None,
        "target_manifest_pin_sha256": None,
        "failed_step": None,
        "error": None,
        "updated_at_utc": _utc_iso(),
    }
    _atomic_write_json(journal_path, journal, mode=0o600)
    _atomic_write_json(_journal_root(runtime_root) / "latest.json", {"schema": "jcv.cd-journal-latest/v1", "tx_id": tx_id}, mode=0o600)

    lock_fds: list[int] = []
    mutated = False
    marker_created = False
    current_step = "pre_marker_verify"
    try:
        _assert_real_dir(target_dir, "target release_dir")
        ok, err, verified = verify_release_dir(target_dir)
        if not ok:
            raise ReleaseError("TARGET_VERIFY_FAILED", f"cannot activate unverified release {target_dir}: {err}")

        rel_meta = _load_json_regular(target_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
        target_sha = rel_meta.get("sha")
        if not isinstance(target_sha, str) or not SHA40_RE.fullmatch(target_sha) or target_dir.name != target_sha:
            raise ReleaseError("INVALID_RELEASE_MANIFEST", f"release sha mismatch for {target_dir}")

        _, target_map = _load_vm_manifest(target_dir, check_hashes=True)
        target_ext_inputs = _load_external_inputs(target_dir)
        _assert_manifest_boundary(target_map, target_ext_inputs)
        target_manifest_bytes = (target_dir / VM_MANIFEST_REL).read_bytes()
        target_manifest_sha = hashlib.sha256(target_manifest_bytes).hexdigest()
        live_cfg_path = runtime_root / LOCAL_CONFIG_REL
        _assert_regular_file(live_cfg_path, f"live {LOCAL_CONFIG_REL}")
        if rel_meta.get("vm_runtime_manifest_sha256") != target_manifest_sha or rel_meta.get("vm_config_sha256") != _file_sha256(live_cfg_path):
            raise ReleaseError("RELEASE_PIN_MISMATCH", "target release metadata does not match manifest or live config")

        journal.update({"target_sha": target_sha, "target_manifest_pin_sha256": target_manifest_sha})

        current_step = "marker"
        _acquire_maintenance_marker(marker_path, tx_id, "activate", target_sha)
        marker_created = True
        journal.update({"state": "MARKER_SET", "marker_owned": True, "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)

        current_step = "wait_and_prechecks"
        lock_fds = _wait_lanes_and_acquire_locks(runtime_root, host_cfg, wait_sec=_default_lock_wait_sec(runtime_root, host_cfg, lock_wait_sec, prod_default=PROD_ACTIVATE_LOCK_WAIT_SEC), launchd_probe=launchd_probe)
        active_sha, prev_release_dir = _active_release_from_link(link_path, runtime_root)
        if prev_sha and active_sha != prev_sha:
            raise ReleaseError("LIVE_SHA_MISMATCH_PREV_SHA", f"live current is {active_sha}, expected prev_sha {prev_sha}")
        prev_ok, prev_err, _ = verify_release_dir(prev_release_dir)
        if not prev_ok:
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"previous active release invalid: {prev_err}")

        pin_file = _resolve_pin_file(runtime_root, pin_file_arg)
        prev_manifest_sha, _ = _verify_live_parity(runtime_root, prev_release_dir, pin_file)
        _, prev_map = _load_vm_manifest(prev_release_dir, check_hashes=False)
        protected_ext = target_ext_inputs | _load_external_inputs(prev_release_dir)
        _assert_manifest_boundary(target_map, protected_ext)
        _assert_manifest_boundary(prev_map, protected_ext)

        added_files, to_backup_replaced = [], []
        for rel in sorted(target_map):
            dst_f = runtime_root / rel
            _assert_no_symlink_ancestors(dst_f, runtime_root)
            if dst_f.is_symlink():
                raise ReleaseError("UNSAFE_SYMLINK", f"live destination is a symlink: {rel}")
            if dst_f.exists():
                if not dst_f.is_file():
                    raise ReleaseError("UNSAFE_DESTINATION", f"live destination is not a file: {rel}")
                to_backup_replaced.append(rel)
            else:
                added_files.append(rel)
        removed_rels = sorted(r for r in (set(prev_map) - set(target_map)) if not _is_forbidden_projection_rel(r, protected_ext))

        prepared_pin = _prepare_manifest_pin_update(pin_file, target_manifest_sha) if pin_file is not None else None
        bk_idx = 1
        replaced_backups = [_backup_live_file(runtime_root, r, backup_dir, bk_idx + i) for i, r in enumerate(to_backup_replaced)]
        bk_idx += len(replaced_backups)
        removed_backups = []
        for r in removed_rels:
            rec = _backup_live_file(runtime_root, r, backup_dir, bk_idx, allow_missing=True)
            if rec.get("existed"):
                removed_backups.append(rec)
                bk_idx += 1
        manifest_backup = _backup_live_file(runtime_root, VM_MANIFEST_REL, backup_dir, bk_idx)
        ext_inputs_backup = _backup_live_file(runtime_root, EXTERNAL_INPUTS_REL, backup_dir, bk_idx + 1, allow_missing=True)

        journal.update({
            "state": "BACKUP_DONE",
            "from_sha": active_sha,
            "from_release_dir": str(prev_release_dir),
            "added_files": added_files,
            "replaced_files": replaced_backups,
            "removed_files": removed_backups,
            "manifest_backup": manifest_backup,
            "external_inputs_backup": ext_inputs_backup,
            "pin_file": str(pin_file) if pin_file is not None else None,
            "prev_manifest_pin_sha256": prepared_pin[2] if prepared_pin is not None else prev_manifest_sha,
            "updated_at_utc": _utc_iso(),
        })
        _atomic_write_json(journal_path, journal, mode=0o600)

        # ---- MUTATION STARTS: from here on, failures keep .qop28-maintenance up! ----
        mutated = True
        current_step = "code"
        journal.update({"mutated": True, "state": "CODE_PROJECTING", "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)

        for rel in sorted(target_map):
            src_f = target_dir / rel
            _atomic_write_bytes(runtime_root / rel, src_f.read_bytes(), 0o755 if (os.stat(str(src_f)).st_mode & 0o111) else 0o644)
        ext_src = target_dir / EXTERNAL_INPUTS_REL
        if ext_src.is_file():
            _atomic_write_bytes(runtime_root / EXTERNAL_INPUTS_REL, ext_src.read_bytes(), 0o644)
        for rel in removed_rels:
            dst_f = runtime_root / rel
            if dst_f.is_file() and not dst_f.is_symlink():
                dst_f.unlink()
                _fsync_dir(dst_f.parent)
        journal.update({"state": "CODE_PROJECTED", "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)

        current_step = "manifest"
        _atomic_write_bytes(runtime_root / VM_MANIFEST_REL, target_manifest_bytes, 0o644)
        journal.update({"state": "MANIFEST_UPDATED", "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)

        current_step = "pin"
        pin_updated = False
        if pin_file is not None and prepared_pin is not None:
            _atomic_write_bytes(pin_file, prepared_pin[0], prepared_pin[1])
            pin_updated = True
        journal.update({"state": "PIN_UPDATED", "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)

        current_step = "current"
        _atomic_symlink(target_dir, link_path)
        journal.update({"state": "CURRENT_SWITCHED", "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)

        journal.update({"state": "COMPLETED", "marker_owned": False, "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)
        _release_owned_maintenance_marker(marker_path, expected_tx_id=tx_id)
        _prune_old_journals(runtime_root, keep=5)
    except BaseException as exc:
        if mutated:
            journal.update({"state": "FAILED", "failed_step": current_step, "error": f"{type(exc).__name__}: {exc}", "updated_at_utc": _utc_iso()})
            _atomic_write_json(journal_path, journal, mode=0o600)
            if isinstance(exc, ReleaseError):
                exc.retryable_busy = False
        else:
            marker_released = _release_owned_maintenance_marker(marker_path, expected_tx_id=tx_id) if marker_created else True
            journal.update({"state": "ABORTED", "marker_owned": False, "failed_step": current_step, "error": f"{type(exc).__name__}: {exc}", "updated_at_utc": _utc_iso()})
            _atomic_write_json(journal_path, journal, mode=0o600)
            if isinstance(exc, ReleaseError) and exc.code in BUSY_ERROR_CODES and marker_released and journal.get("state") == "ABORTED" and journal.get("mutated") is False:
                exc.retryable_busy = True
        raise
    finally:
        _release_runtime_locks(lock_fds)

    return {
        "ok": True,
        "phase": "activate",
        "tx_id": tx_id,
        "sha": target_sha,
        "from_sha": active_sha,
        "projected_files": len(target_map),
        "added_files": added_files,
        "removed_files": removed_rels,
        "pin_updated": pin_updated,
    }


def _already_at_completed_target(journal: dict, target_dir: Path, link_path: Path, runtime_root: Path) -> bool:
    if journal.get("state") != "COMPLETED" or target_dir.is_symlink() or not SHA40_RE.fullmatch(target_dir.name) or journal.get("target_sha") != target_dir.name:
        return False
    try:
        active_sha, active_dir = _active_release_from_link(link_path, runtime_root)
        return active_sha == target_dir.name and active_dir == target_dir.resolve()
    except ReleaseError:
        return False


def cmd_rollback(
    runtime_root: Path,
    target_dir: Path,
    link_path: Path,
    *,
    pin_file_arg: str | None = None,
    maintenance_marker_arg: str | None = None,
    lock_wait_sec: float | None = None,
    launchd_probe=None,
) -> dict:
    """Journal-only rollback. Never overwrites live files without a mutated journal; never reads broken release."""
    _assert_real_dir(runtime_root, "runtime_root")
    host_cfg = _load_host_config(runtime_root)
    marker_default = _resolve_maintenance_marker(runtime_root, maintenance_marker_arg)

    try:
        journal, journal_path = _load_latest_journal_strict(runtime_root)
    except ReleaseError as exc:
        if exc.code == "CORRUPT_JOURNAL" and not marker_default.exists() and not marker_default.is_symlink():
            _acquire_maintenance_marker(marker_default, f"corrupt-{os.getpid()}", "rollback-corrupt-journal", "0" * 40)
        raise

    # No journal or pre-mutation / already-rolled-back / already-at-completed-target: touch ZERO live files!
    if journal is None or journal["mutated"] is False or journal["state"] == "ROLLED_BACK" or _already_at_completed_target(journal, target_dir, link_path, runtime_root):
        mpath = Path(journal["marker_path"]) if (journal and isinstance(journal.get("marker_path"), str)) else marker_default
        owned_marker = _read_owned_marker(mpath)
        if owned_marker is not None:
            expected_tx = journal["tx_id"] if journal is not None else None
            if expected_tx is None or owned_marker.get("tx_id") != expected_tx:
                raise ReleaseError("CORRUPT_JOURNAL", f"marker tx_id={owned_marker.get('tx_id')!r} conflicts with journal tx_id={expected_tx!r}")
        cleaned = _release_owned_maintenance_marker(
            mpath,
            expected_tx_id=journal["tx_id"] if journal else None,
            require_dead_or_self=True,
        )
        if journal is not None and journal_path is not None and journal["state"] not in FINAL_JOURNAL_STATES:
            journal.update({"state": "ABORTED", "marker_owned": False, "updated_at_utc": _utc_iso()})
            _atomic_write_json(journal_path, journal, mode=0o600)
        return {
            "ok": True,
            "phase": "rollback",
            "status": "NOTHING_TO_ROLL_BACK",
            "tx_id": journal["tx_id"] if journal else None,
            "marker_cleaned": cleaned,
            "restored_files": 0,
            "deleted_added_files": [],
        }

    def validate_target() -> dict:
        _assert_real_dir(target_dir, "target release_dir")
        ok, err, _ = verify_release_dir(target_dir)
        if not ok:
            raise ReleaseError("ROLLBACK_TARGET_INVALID", f"cannot rollback to unverified release {target_dir}: {err}")
        rel_meta = _load_json_regular(target_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
        target_sha = rel_meta.get("sha")
        if not isinstance(target_sha, str) or not SHA40_RE.fullmatch(target_sha) or target_dir.name != target_sha:
            raise ReleaseError("INVALID_RELEASE_MANIFEST", f"release sha mismatch for {target_dir}")
        if journal.get("from_sha") != target_sha:
            raise ReleaseError("JOURNAL_TARGET_MISMATCH", f"journal from_sha {journal.get('from_sha')!r} != rollback target {target_sha!r}")
        return rel_meta

    # Reject a bad request before pausing a completed release. Interrupted transactions
    # still need the marker first, even if their rollback target is unusable.
    if journal["state"] == "COMPLETED":
        meta = validate_target()
        _assert_regular_file(runtime_root / LOCAL_CONFIG_REL, LOCAL_CONFIG_REL)
        if meta.get("vm_config_sha256") != _file_sha256(runtime_root / LOCAL_CONFIG_REL):
            raise ReleaseError("RELEASE_PIN_MISMATCH", "rollback target does not match live config")

    marker_path = Path(journal["marker_path"]) if isinstance(journal.get("marker_path"), str) else marker_default
    rb_tx_id = journal["tx_id"]
    initial_state = journal["state"]
    target_sha_hint = target_dir.name if SHA40_RE.fullmatch(target_dir.name) else ("0" * 40)
    created_fresh_marker = False
    existing_owned = _read_owned_marker(marker_path)
    if existing_owned is not None:
        if existing_owned.get("tx_id") != rb_tx_id:
            raise ReleaseError("CORRUPT_JOURNAL", f"marker tx_id={existing_owned.get('tx_id')!r} conflicts with journal tx_id={rb_tx_id!r}")
        if not _pid_dead_or_self(existing_owned.get("pid")):
            raise ReleaseError("MAINTENANCE_MARKER_IN_USE", f"active maintenance marker held by live pid {existing_owned.get('pid')}")
        _atomic_write_bytes(marker_path, _marker_payload(rb_tx_id, "rollback", target_sha_hint), 0o600)
    elif marker_path.exists() or marker_path.is_symlink():
        raise ReleaseError("MAINTENANCE_MARKER_ALREADY_PRESENT", f"operator maintenance marker present: {marker_path}")
    else:
        _acquire_maintenance_marker(marker_path, rb_tx_id, "rollback", target_sha_hint)
        created_fresh_marker = True

    lock_fds: list[int] = []
    rb_mutated = False
    restored_files = 0
    deleted_added: list[str] = []
    try:
        rel_meta = validate_target()
        target_sha = rel_meta["sha"]
        lock_fds = _wait_lanes_and_acquire_locks(
            runtime_root,
            host_cfg,
            wait_sec=_default_lock_wait_sec(runtime_root, host_cfg, lock_wait_sec, minimum=3.0),
            launchd_probe=launchd_probe,
        )
        backup_dir = journal_path.parent / "backups"
        _assert_real_dir(backup_dir, "journal backup dir")

        # Validate schema & verify ALL backups strictly from target_dir + journal (never live root!)
        replaced_raw = journal.get("replaced_files")
        removed_raw = journal.get("removed_files")
        added_raw = journal.get("added_files")
        if not isinstance(replaced_raw, list) or not isinstance(removed_raw, list) or not isinstance(added_raw, list):
            raise ReleaseError("CORRUPT_JOURNAL", "journal file lists malformed")
        replaced_data = [(e, _verify_backup_entry(backup_dir, e)) for e in replaced_raw]
        removed_data = [(e, _verify_backup_entry(backup_dir, e)) for e in removed_raw]
        manifest_bk = journal.get("manifest_backup")
        if not isinstance(manifest_bk, dict) or manifest_bk.get("rel") != VM_MANIFEST_REL:
            raise ReleaseError("CORRUPT_JOURNAL", "journal missing manifest_backup")
        manifest_bytes = _verify_backup_entry(backup_dir, manifest_bk)
        if manifest_bytes is None:
            raise ReleaseError("CORRUPT_JOURNAL", "journal manifest_backup marked non-existent")
        ext_bk = journal.get("external_inputs_backup")
        ext_bytes = _verify_backup_entry(backup_dir, ext_bk)

        protected_ext = _load_external_inputs(target_dir)
        if ext_bytes is not None:
            try:
                ext_doc = json.loads(ext_bytes.decode("utf-8"))
            except (UnicodeDecodeError, ValueError) as exc:
                raise ReleaseError("CORRUPT_JOURNAL", f"corrupt external_inputs_backup JSON: {type(exc).__name__}") from None
            if isinstance(ext_doc, dict) and isinstance(ext_doc.get("paths"), list):
                protected_ext |= set(ext_doc["paths"])

        pin_file = _resolve_pin_file(runtime_root, pin_file_arg)
        restore_pin_sha = str(journal.get("prev_manifest_pin_sha256") or hashlib.sha256((target_dir / VM_MANIFEST_REL).read_bytes()).hexdigest())
        prepared_pin = _prepare_manifest_pin_update(pin_file, restore_pin_sha) if pin_file is not None else None

        # Check under lock too, including retries of incomplete transactions.
        _assert_regular_file(runtime_root / LOCAL_CONFIG_REL, LOCAL_CONFIG_REL)
        if rel_meta.get("vm_config_sha256") != _file_sha256(runtime_root / LOCAL_CONFIG_REL):
            raise ReleaseError("RELEASE_PIN_MISMATCH", "rollback target does not match live config")

        rb_mutated = True
        journal.update({"state": "ROLLING_BACK", "mutated": True, "marker_owned": True, "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)
        for entry, data in replaced_data + removed_data:
            if data is None:
                raise ReleaseError("CORRUPT_JOURNAL", f"missing backup payload for {entry!r}")
            rel = entry["rel"]
            if _is_forbidden_projection_rel(rel, protected_ext):
                raise ReleaseError("MANIFEST_POLICY_OVERLAP", f"refusing restore into protected path: {rel}")
            dst = runtime_root / rel
            _assert_no_symlink_ancestors(dst, runtime_root)
            _atomic_write_bytes(dst, data, int(entry["mode"]) & 0o777)
            restored_files += 1

        for rel in added_raw:
            _validate_rel_path(rel, "journal added_files")
            if _is_forbidden_projection_rel(rel, protected_ext):
                continue
            dst = runtime_root / rel
            if dst.is_file() and not dst.is_symlink():
                dst.unlink()
                _fsync_dir(dst.parent)
                deleted_added.append(rel)

        if ext_bytes is not None and isinstance(ext_bk, dict):
            _atomic_write_bytes(runtime_root / EXTERNAL_INPUTS_REL, ext_bytes, int(ext_bk["mode"]) & 0o777)
        elif isinstance(ext_bk, dict) and ext_bk.get("existed") is False and (runtime_root / EXTERNAL_INPUTS_REL).is_file():
            (runtime_root / EXTERNAL_INPUTS_REL).unlink()
            _fsync_dir((runtime_root / EXTERNAL_INPUTS_REL).parent)

        _atomic_write_bytes(runtime_root / VM_MANIFEST_REL, manifest_bytes, int(manifest_bk["mode"]) & 0o777)
        if pin_file is not None and prepared_pin is not None:
            _atomic_write_bytes(pin_file, prepared_pin[0], prepared_pin[1])

        _atomic_symlink(target_dir, link_path)
        _verify_live_parity(runtime_root, target_dir, pin_file)

        journal.update({"state": "ROLLED_BACK", "mutated": False, "marker_owned": False, "rolled_back_at_utc": _utc_iso(), "updated_at_utc": _utc_iso()})
        _atomic_write_json(journal_path, journal, mode=0o600)
        _release_owned_maintenance_marker(marker_path, expected_tx_id=rb_tx_id)
    except BaseException as exc:
        # M1: ONLY release freshly created marker if state was COMPLETED and abort happened strictly due to lane/lock busy!
        if (
            not rb_mutated
            and created_fresh_marker
            and initial_state == "COMPLETED"
            and isinstance(exc, ReleaseError)
            and exc.code in ("LANES_STILL_RUNNING", "RUNTIME_LOCK_BUSY")
        ):
            _release_owned_maintenance_marker(marker_path, expected_tx_id=rb_tx_id)
        raise
    finally:
        _release_runtime_locks(lock_fds)

    return {"ok": True, "phase": "rollback", "status": "ROLLED_BACK", "tx_id": rb_tx_id, "sha": target_sha, "target": str(target_dir), "restored_files": restored_files, "deleted_added_files": deleted_added}


def _resolve_binary(candidates: list[str], err_code: str, label: str) -> str:
    for item in candidates:
        if item and os.path.isfile(item) and os.access(item, os.X_OK):
            return item
    raise ReleaseError(err_code, f"unable to locate executable {label} for healthcheck")


def cmd_healthcheck(
    runtime_root: Path,
    expected_sha: str,
    link_path: Path,
    *,
    pin_file_arg: str | None = None,
    maintenance_marker_arg: str | None = None,
    node_bin_arg: str | None = None,
    timeout_sec: float = DEFAULT_HEALTHCHECK_TIMEOUT_SEC,
    allow_maintenance_marker: bool = False,
) -> dict:
    if not SHA40_RE.fullmatch(expected_sha):
        raise ReleaseError("INVALID_SHA", f"expected_sha must be 40-char hex, got {expected_sha!r}")
    if float(timeout_sec) <= 0:
        raise ReleaseError("INVALID_TIMEOUT", f"timeout_sec must be positive, got {timeout_sec!r}")
    deadline = time.monotonic() + float(timeout_sec)

    def _rem(cap: float, step_label: str) -> float:
        rem = deadline - time.monotonic()
        if rem <= 0:
            raise ReleaseError("HEALTHCHECK_BUDGET_EXCEEDED", f"healthcheck budget ({timeout_sec}s) exhausted before {step_label}")
        return min(cap, rem)

    _assert_real_dir(runtime_root, "runtime_root")
    marker_path = _resolve_maintenance_marker(runtime_root, maintenance_marker_arg)
    if not allow_maintenance_marker and (marker_path.exists() or marker_path.is_symlink()):
        raise ReleaseError("MAINTENANCE_MARKER_PRESENT", f"maintenance marker present during healthcheck: {marker_path}")
    if not allow_maintenance_marker:
        _check_no_incomplete_journal(runtime_root)

    active_sha, active_dir = _active_release_from_link(link_path, runtime_root)
    if active_sha != expected_sha:
        raise ReleaseError("ACTIVE_SHA_MISMATCH", f"current is {active_sha}, expected {expected_sha}")
    if _load_json_regular(active_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME).get("sha") != expected_sha:
        raise ReleaseError("RELEASE_MANIFEST_SHA_MISMATCH", f"{RELEASE_MANIFEST_FILENAME} sha mismatch")
    ok, err, _ = verify_release_dir(active_dir)
    if not ok:
        raise ReleaseError("HEALTHCHECK_VERIFY_FAILED", err)

    pin_file = _resolve_pin_file(runtime_root, pin_file_arg)
    manifest_sha, config_sha = _verify_live_parity(runtime_root, active_dir, pin_file)
    if pin_file is not None and _read_config_pin_sha(pin_file, "external pin file") != config_sha:
        raise ReleaseError("EXTERNAL_CONFIG_PIN_MISMATCH", "external PODCAST_VM_CONFIG_SHA256 does not match .podcast-local.json")

    _validate_bash_syntax(runtime_root / "podcast/tools/post-close-trigger.sh", "live post-close-trigger.sh", _rem(5.0, "syntax_checks"))
    _validate_bash_syntax(runtime_root / "podcast/tools/podcast-release-trigger.sh", "live podcast-release-trigger.sh", _rem(5.0, "syntax_checks"))
    _rem(1.0, "syntax_checks")
    _validate_python_syntax(runtime_root / "podcast/tools/run-drive-receive-tick.py", "live run-drive-receive-tick.py")

    enabled = set(_load_json_regular(runtime_root / LOCAL_CONFIG_REL, LOCAL_CONFIG_REL).get("enabledLanes") or [])
    missing = sorted(set(SUPPORTED_LANES) - enabled)
    if missing:
        raise ReleaseError("MISSING_ENABLED_LANES", f"missing required lane(s) in .podcast-local.json: {', '.join(missing)}")

    rt_real = runtime_root.resolve()
    host_cfg = _load_host_config(runtime_root)
    contract_node = ""
    if (rt_real / DRIVE_CONTRACT_REL).is_file() and not (rt_real / DRIVE_CONTRACT_REL).is_symlink():
        try:
            contract_node = str(json.loads((rt_real / DRIVE_CONTRACT_REL).read_text(encoding="utf-8")).get("node_binary") or "")
        except (OSError, ValueError):
            contract_node = ""
    node_bin = _resolve_binary(
        [node_bin_arg or "", str(host_cfg.get("node_binary") or ""), contract_node, shutil.which("node") or "", os.path.expanduser("~/.nvm/versions/node/v24.13.1/bin/node"), "/opt/homebrew/bin/node", "/usr/local/bin/node"],
        "NODE_BINARY_NOT_FOUND",
        "node",
    )
    try:
        pinned_ns = runpy.run_path(str(rt_real / "podcast/tools/lib/pinned_python.py"))
        python_bin = pinned_ns["resolve_pinned_python"](repo_root=rt_real, notify=False)
    except Exception as exc:
        raise ReleaseError("PYTHON_BINARY_NOT_FOUND", str(exc)) from None
    env = {"PATH": f"{Path(node_bin).parent}:{Path(python_bin).parent}:/usr/bin:/bin", "TZ": "Asia/Taipei", "PYTHONDONTWRITEBYTECODE": "1", "PODCAST_VM_MANIFEST_SHA256": manifest_sha, "PODCAST_VM_CONFIG_SHA256": config_sha}

    verified_lanes: list[str] = []
    for lane in SUPPORTED_LANES:
        t = _rem(8.0, f"lane={lane}")
        try:
            proc = subprocess.run([node_bin, str(rt_real / "podcast/tools/run-temporary-vm-lane.mjs"), "--mode", "production-vm", "--verify-only", lane], cwd=str(rt_real / "podcast"), env=env, capture_output=True, text=True, timeout=t, check=False)
        except subprocess.TimeoutExpired:
            raise ReleaseError("LANE_VERIFY_TIMEOUT", f"lane={lane} timed out after {t:.1f}s") from None
        if proc.returncode != 0:
            raise ReleaseError("LANE_VERIFY_FAILED", f"lane={lane} rc={proc.returncode}: {proc.stderr.strip()[:240]}")
        try:
            payload = json.loads(proc.stdout)
        except ValueError:
            raise ReleaseError("LANE_VERIFY_INVALID_JSON", f"lane={lane} stdout not JSON") from None
        if payload.get("ok") is not True:
            raise ReleaseError("LANE_VERIFY_NOT_OK", f"lane={lane} returned ok={payload.get('ok')!r}")
        verified_lanes.append(lane)

    dr_t = _rem(10.0, "drive-receive")
    try:
        dr_proc = subprocess.run([python_bin, "-I", "-B", str(rt_real / "podcast/tools/run-drive-receive-tick.py"), "--runtime-contract", str(rt_real / DRIVE_CONTRACT_REL), "--verify-only"], cwd=str(rt_real / "podcast"), env=env, capture_output=True, text=True, timeout=dr_t, check=False)
    except subprocess.TimeoutExpired:
        raise ReleaseError("DRIVE_RECEIVE_VERIFY_TIMEOUT", f"run-drive-receive-tick.py timed out after {dr_t:.1f}s") from None
    if dr_proc.returncode != 0:
        raise ReleaseError("DRIVE_RECEIVE_VERIFY_FAILED", f"rc={dr_proc.returncode} {dr_proc.stderr.strip()[:200]}")
    try:
        dr_payload = json.loads(dr_proc.stdout)
    except ValueError:
        raise ReleaseError("DRIVE_RECEIVE_VERIFY_INVALID_JSON", "drive-receive stdout not JSON") from None
    if dr_payload.get("status") != "VERIFIED_ONLY":
        raise ReleaseError("DRIVE_RECEIVE_VERIFY_NOT_OK", f"unexpected status={dr_payload.get('status')!r}")

    return {"ok": True, "phase": "healthcheck", "sha": expected_sha, "active_dir": str(active_dir), "config_pin_matched": pin_file is not None, "verified_lanes": verified_lanes, "drive_receive": dr_payload.get("status"), "timeout_budget_sec": float(timeout_sec)}


def cmd_bootstrap_baseline(
    source_dir: Path,
    runtime_root: Path,
    sha: str,
    *,
    pin_file_arg: str | None = None,
    maintenance_marker_arg: str | None = None,
    node_bin_arg: str | None = None,
    repo: str = "qw2811569/jcv-podcast",
    branch: str = "release/p3-drive-flow-v3",
    component: str = "podcast-runtime",
) -> dict:
    """First-time enablement: verify live root matches `source_dir`, register `releases/<sha>` + `current`, run healthcheck."""
    link_path = runtime_root / "current"
    if link_path.exists() or link_path.is_symlink():
        raise ReleaseError("ALREADY_MIGRATED", f"{link_path} already exists; refusing overwrite")

    preflight_res = cmd_preflight(source_dir, runtime_root, pin_file_arg=pin_file_arg, maintenance_marker_arg=maintenance_marker_arg, require_migrated=False, allow_maintenance_marker=True)
    release_dir = runtime_root / "releases" / sha
    prepare_res = cmd_prepare(source_dir, runtime_root, release_dir, sha, repo=repo, branch=branch, component=component)
    created_link = False
    try:
        pin_file = _resolve_pin_file(runtime_root, pin_file_arg)
        host_cfg = _load_host_config(runtime_root)
        lock_fds = _wait_lanes_and_acquire_locks(runtime_root, host_cfg, wait_sec=_default_lock_wait_sec(runtime_root, host_cfg, None))
        try:
            _verify_live_parity(runtime_root, release_dir, pin_file)
            _atomic_symlink(release_dir, link_path)
            created_link = True
        finally:
            _release_runtime_locks(lock_fds)
        health_res = cmd_healthcheck(
            runtime_root,
            sha,
            link_path,
            pin_file_arg=pin_file_arg,
            maintenance_marker_arg=maintenance_marker_arg,
            node_bin_arg=node_bin_arg,
            allow_maintenance_marker=True,
        )
    except BaseException:
        if created_link and link_path.is_symlink():
            link_path.unlink(missing_ok=True)
            _fsync_dir(link_path.parent)
        shutil.rmtree(str(release_dir), ignore_errors=True)
        raise

    return {"ok": True, "phase": "bootstrap-baseline", "sha": sha, "preflight": preflight_res, "prepare": prepare_res, "healthcheck": health_res}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Option 1 journaled immutable release manager for jcv-podcast")
    sub = parser.add_subparsers(dest="command", required=True)

    p_pre = sub.add_parser("preflight")
    p_pre.add_argument("--source-dir", required=True)
    p_pre.add_argument("--runtime-root", required=True)
    p_pre.add_argument("--prev-sha", default="")
    p_pre.add_argument("--pin-file")
    p_pre.add_argument("--maintenance-marker")

    p_prep = sub.add_parser("prepare")
    p_prep.add_argument("--source-dir", required=True)
    p_prep.add_argument("--runtime-root", required=True)
    p_prep.add_argument("--release-dir", required=True)
    p_prep.add_argument("--sha", required=True)
    p_prep.add_argument("--repo", default="qw2811569/jcv-podcast")
    p_prep.add_argument("--branch", default="release/p3-drive-flow-v3")
    p_prep.add_argument("--component", default="podcast-runtime")

    for cmd_name in ("activate", "rollback"):
        p_sw = sub.add_parser(cmd_name)
        p_sw.add_argument("--runtime-root", required=True)
        p_sw.add_argument("--target", required=True)
        p_sw.add_argument("--link", required=True)
        if cmd_name == "activate":
            p_sw.add_argument("--prev-sha", default="")
        p_sw.add_argument("--pin-file")
        p_sw.add_argument("--maintenance-marker")
        p_sw.add_argument("--lock-wait-sec", type=float)

    p_hc = sub.add_parser("healthcheck")
    p_hc.add_argument("--runtime-root", required=True)
    p_hc.add_argument("--expected-sha", required=True)
    p_hc.add_argument("--link", required=True)
    p_hc.add_argument("--pin-file")
    p_hc.add_argument("--maintenance-marker")
    p_hc.add_argument("--node-bin")
    p_hc.add_argument("--python-bin", help=argparse.SUPPRESS)
    p_hc.add_argument("--timeout-sec", type=float, default=DEFAULT_HEALTHCHECK_TIMEOUT_SEC)
    p_hc.add_argument("--allow-maintenance-marker", action="store_true")

    p_boot = sub.add_parser("bootstrap-baseline")
    p_boot.add_argument("--source-dir", required=True)
    p_boot.add_argument("--runtime-root", required=True)
    p_boot.add_argument("--sha", required=True)
    p_boot.add_argument("--pin-file")
    p_boot.add_argument("--maintenance-marker")
    p_boot.add_argument("--node-bin")
    p_boot.add_argument("--python-bin", help=argparse.SUPPRESS)
    p_boot.add_argument("--repo", default="qw2811569/jcv-podcast")
    p_boot.add_argument("--branch", default="release/p3-drive-flow-v3")
    p_boot.add_argument("--component", default="podcast-runtime")

    p_ver = sub.add_parser("verify")
    p_ver.add_argument("--release-dir", required=True)

    args = parser.parse_args(argv)
    if getattr(args, "python_bin", None) is not None:
        parser.error("--python-bin 已停用，正式環境讀取鎖定設定，測試請改用 PODCAST_PYTHON_BIN")
    try:
        if args.command == "preflight":
            out = cmd_preflight(Path(args.source_dir), Path(args.runtime_root), prev_sha=args.prev_sha, pin_file_arg=args.pin_file, maintenance_marker_arg=args.maintenance_marker)
        elif args.command == "prepare":
            out = cmd_prepare(Path(args.source_dir), Path(args.runtime_root), Path(args.release_dir), args.sha, repo=args.repo, branch=args.branch, component=args.component)
        elif args.command == "activate":
            out = cmd_activate(Path(args.runtime_root), Path(args.target), Path(args.link), prev_sha=args.prev_sha, pin_file_arg=args.pin_file, maintenance_marker_arg=args.maintenance_marker, lock_wait_sec=args.lock_wait_sec)
        elif args.command == "rollback":
            out = cmd_rollback(Path(args.runtime_root), Path(args.target), Path(args.link), pin_file_arg=args.pin_file, maintenance_marker_arg=args.maintenance_marker, lock_wait_sec=args.lock_wait_sec)
        elif args.command == "healthcheck":
            out = cmd_healthcheck(Path(args.runtime_root), args.expected_sha, Path(args.link), pin_file_arg=args.pin_file, maintenance_marker_arg=args.maintenance_marker, node_bin_arg=args.node_bin, timeout_sec=args.timeout_sec, allow_maintenance_marker=args.allow_maintenance_marker)
        elif args.command == "bootstrap-baseline":
            out = cmd_bootstrap_baseline(Path(args.source_dir), Path(args.runtime_root), args.sha, pin_file_arg=args.pin_file, maintenance_marker_arg=args.maintenance_marker, node_bin_arg=args.node_bin, repo=args.repo, branch=args.branch, component=args.component)
        else:
            ok, err, verified = verify_release_dir(Path(args.release_dir))
            if not ok:
                raise ReleaseError("VERIFY_FAILED", err)
            out = {"ok": True, "phase": "verify", "release_dir": args.release_dir, "verified_files": len(verified)}
    except ReleaseError as exc:
        print(json.dumps({"ok": False, "command": args.command, "code": exc.code, "error": exc.detail}, ensure_ascii=False), file=sys.stderr)
        return EXIT_BUSY if (args.command in ("preflight", "activate") and exc.retryable_busy) else 1

    print(json.dumps(out, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
