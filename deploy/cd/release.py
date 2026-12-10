#!/usr/bin/env python3
"""Immutable release manager & guarded runtime projector for jcv-podcast (CD-4 Option 1).

Compatible with `/usr/bin/python3 -I -B` (Python 3.9+ standard library only).

Architecture (Option 1 per 2026-12-10 ruling):
  - `releases/<sha>/` + `current` symlink form the immutable code store (verified by
    SHA256SUMS, zero symlinks, 5 releases retained).
  - Mutable runtime data (`podcast/epNN/**`, `podcast/data/**`, `.tmp/`, logs, locks,
    `deploy/runtime-external-inputs.json`, `.podcast-local.json`, `.git/`) stay in place
    under `<runtime_root>/` as real directories/files — never moved, never symlinked.
  - `.host-runtime/bin/jcv-podcast-lane.sh` and LaunchAgent plists are NOT modified.
  - `activate` places `.qop28-maintenance` first (refusing and never deleting if an
    operator marker already exists), waits for running lanes + advisory locks, verifies
    100% live parity with the previous completed release, backs up all replaced/removed
    files (bytes + mode) + writes a step journal under `<runtime_root>/.cd-journal/`,
    switches strictly in order `code -> manifest -> pin (PODCAST_VM_MANIFEST_SHA256 only)
    -> current`, and keeps `.qop28-maintenance` in place on any mid-switch failure so
    lanes never execute a mixed release.
  - `rollback` relies ONLY on journal + backup + `<prev_release_dir>`, never reading the
    broken release manifest or running broken release code.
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
import secrets
import shutil
import subprocess
import sys
import time

SHA40_RE = re.compile(r"^[0-9a-f]{40}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
MANIFEST_PIN_LINE_RE = re.compile(r"^((?:export\s+)?PODCAST_VM_MANIFEST_SHA256=)([^\r\n]*)$")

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

LOCK_FILES = (
    "podcast/.tmp/post-close/producer.lock",
    "podcast/data/drive-receive.lock",
)

RELEASE_WRAPPER_FILES = (
    ("deploy/cd/release.py", 0o755),
    ("deploy/runtime-external-inputs.json", 0o644),
)

HOST_CONFIG_FILENAME = ".cd-host-config.json"
RELEASE_MANIFEST_FILENAME = ".jcv-release-manifest.json"
JOURNAL_DIR_NAME = ".cd-journal"
MARKER_OWNER_TAG = "jcv-podcast-cd"
VM_MANIFEST_REL = "deploy/vm-runtime-manifest.json"
EXTERNAL_INPUTS_REL = "deploy/runtime-external-inputs.json"
DRIVE_CONTRACT_REL = "deploy/drive-candidate-runtime.production.json"
LOCAL_CONFIG_REL = ".podcast-local.json"
DEFAULT_HEALTHCHECK_TIMEOUT_SEC = 50.0
INCOMPLETE_JOURNAL_STATES = frozenset(
    {"BACKUP_DONE", "CODE_PROJECTED", "MANIFEST_UPDATED", "PIN_UPDATED", "CURRENT_SWITCHED", "FAILED"}
)


class ReleaseError(RuntimeError):
    """Structured error raised during jcv-podcast CD lifecycle operations."""

    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code = code
        self.detail = detail or code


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
    payload = (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    _atomic_write_bytes(path, payload, mode)


def _atomic_symlink(target_dir: Path, link_path: Path) -> None:
    if link_path.exists() and not link_path.is_symlink():
        raise ReleaseError("UNSAFE_LINK_TARGET", f"refusing to overwrite non-symlink path: {link_path}")
    link_parent = link_path.parent
    if link_parent.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"link parent must not be a symlink: {link_parent}")
    link_parent.mkdir(parents=True, exist_ok=True, mode=0o755)
    tmp = link_parent / f".{link_path.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp"
    if tmp.exists() or tmp.is_symlink():
        tmp.unlink()
    os.symlink(str(target_dir), str(tmp))
    try:
        os.replace(str(tmp), str(link_path))
        _fsync_dir(link_parent)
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
    if (
        not isinstance(rel, str)
        or not rel
        or "\x00" in rel
        or "\\" in rel
        or rel.startswith("/")
        or any(part in ("", ".", "..") for part in rel.split("/"))
    ):
        raise ReleaseError("INVALID_REL_PATH", f"unsafe relative path in {label}: {rel!r}")


def _load_json_regular(path: Path, label: str) -> dict:
    _assert_regular_file(path, label)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, ValueError) as exc:
        raise ReleaseError("INVALID_JSON", f"{label} parse failed: {type(exc).__name__}: {exc}") from None
    if not isinstance(data, dict):
        raise ReleaseError("INVALID_JSON", f"{label} root must be a JSON object")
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
    cfg = _load_host_config(runtime_root)
    raw = cfg.get("pin_file")
    if isinstance(raw, str) and raw.strip():
        return Path(os.path.expanduser(raw.strip()))
    if _is_prod_runtime_root(runtime_root):
        return Path.home() / ".config" / "jcv-podcast" / "mac-pins.runtime-jcv-podcast.env"
    return None


def _resolve_maintenance_marker(runtime_root: Path, marker_arg: str | None) -> Path:
    if marker_arg:
        return Path(os.path.expanduser(marker_arg))
    cfg = _load_host_config(runtime_root)
    raw = cfg.get("maintenance_marker_file")
    if isinstance(raw, str) and raw.strip():
        return Path(os.path.expanduser(raw.strip()))
    if _is_prod_runtime_root(runtime_root):
        return Path.home() / ".config" / "jcv-podcast" / ".qop28-maintenance"
    return runtime_root / ".qop28-maintenance"


def _load_external_inputs(root: Path) -> set[str]:
    policy_path = root / EXTERNAL_INPUTS_REL
    if not policy_path.exists() and not policy_path.is_symlink():
        return set()
    policy = _load_json_regular(policy_path, EXTERNAL_INPUTS_REL)
    paths = policy.get("paths", [])
    if not isinstance(paths, list):
        raise ReleaseError("INVALID_EXTERNAL_INPUTS", "paths must be an array")
    result: set[str] = set()
    for rel in paths:
        _validate_rel_path(rel, EXTERNAL_INPUTS_REL)
        result.add(rel)
    return result


def _is_forbidden_projection_rel(rel: str, external_inputs: set[str]) -> bool:
    if rel in external_inputs or rel in (LOCAL_CONFIG_REL, ".git", HOST_CONFIG_FILENAME):
        return True
    parts = rel.split("/")
    if ".git" in parts:
        return True
    if parts[0] in ("releases", ".tmp", "current", JOURNAL_DIR_NAME, ".qop28-maintenance", ".host-runtime"):
        return True
    if len(parts) >= 2 and parts[0] == "podcast":
        if parts[1] in (".tmp", ".cache") or re.fullmatch(r"ep[0-9]+", parts[1]):
            return True
    return False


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
        rel = row.get("path")
        sha = row.get("sha256")
        _validate_rel_path(rel, VM_MANIFEST_REL)
        if not isinstance(sha, str) or not SHA256_RE.fullmatch(sha):
            raise ReleaseError("VM_RUNTIME_MANIFEST_INVALID", f"invalid sha256 for {rel!r}")
        if rel in file_map:
            raise ReleaseError("VM_RUNTIME_MANIFEST_INVALID", f"duplicate path {rel!r}")
        file_map[rel] = sha
        if check_hashes:
            fpath = root / rel
            _assert_regular_file(fpath, f"manifest file {rel}")
            actual = _file_sha256(fpath)
            if actual != sha:
                raise ReleaseError("VM_RUNTIME_SOURCE_CHANGED", f"{rel} hash mismatch (expected {sha[:12]}, got {actual[:12]})")
    return manifest, file_map


def _assert_manifest_boundary(manifest_map: dict[str, str], external_inputs: set[str]) -> None:
    forbidden = [rel for rel in sorted(manifest_map) if _is_forbidden_projection_rel(rel, external_inputs)]
    if forbidden:
        raise ReleaseError("MANIFEST_POLICY_OVERLAP", f"forbidden manifest path(s): {', '.join(forbidden[:5])}")


def _validate_python_syntax(path: Path, label: str) -> None:
    _assert_regular_file(path, label)
    try:
        src = path.read_text(encoding="utf-8")
        compile(src, str(path), "exec")
    except (OSError, UnicodeDecodeError, SyntaxError) as exc:
        raise ReleaseError("SYNTAX_CHECK_FAILED", f"{label}: {type(exc).__name__}: {exc}") from None


def _validate_bash_syntax(path: Path, label: str) -> None:
    _assert_regular_file(path, label)
    proc = subprocess.run(["/bin/bash", "-n", str(path)], capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise ReleaseError("SHELL_SYNTAX_FAILED", f"{label}: {proc.stderr.strip()[:300]}")


def _strip_optional_quotes(raw: str) -> tuple[str, str]:
    val = raw.strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
        return val[1:-1], val[0]
    return val, ""


def _read_manifest_pin_sha(pin_path: Path, label: str) -> str:
    """Read ONLY `PODCAST_VM_MANIFEST_SHA256` from `pin_path`. Never inspect or return other lines."""
    _assert_regular_file(pin_path, label)
    try:
        fd = os.open(str(pin_path), os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        with os.fdopen(fd, "r", encoding="utf-8") as stream:
            lines = stream.read().splitlines()
    except (OSError, UnicodeDecodeError) as exc:
        raise ReleaseError("PIN_READ_FAILED", f"cannot read {label}: {type(exc).__name__}") from None

    found: str | None = None
    for raw_line in lines:
        m = MANIFEST_PIN_LINE_RE.match(raw_line.strip())
        if not m:
            continue
        if found is not None:
            raise ReleaseError("PIN_DUPLICATE_KEY", f"duplicate PODCAST_VM_MANIFEST_SHA256 in {label}")
        val, _ = _strip_optional_quotes(m.group(2))
        if not SHA256_RE.fullmatch(val):
            raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", f"invalid PODCAST_VM_MANIFEST_SHA256 in {label}")
        found = val

    if found is None:
        raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", f"PODCAST_VM_MANIFEST_SHA256 missing in {label}")
    return found


def _prepare_manifest_pin_update(pin_path: Path, new_manifest_sha: str) -> tuple[bytes, int, str]:
    """Rewrite ONLY the `PODCAST_VM_MANIFEST_SHA256` line; leave all other lines untouched."""
    if not SHA256_RE.fullmatch(new_manifest_sha):
        raise ReleaseError("PIN_INVALID_VALUE", "new manifest sha must be 64-char hex")
    _assert_regular_file(pin_path, "external pin file")
    mode = os.stat(str(pin_path)).st_mode & 0o777
    try:
        fd = os.open(str(pin_path), os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        with os.fdopen(fd, "r", encoding="utf-8") as stream:
            lines = stream.read().splitlines(keepends=True)
    except (OSError, UnicodeDecodeError) as exc:
        raise ReleaseError("PIN_READ_FAILED", f"cannot read external pin file: {type(exc).__name__}") from None

    old_manifest_sha: str | None = None
    out_lines: list[str] = []
    for raw_line in lines:
        stripped = raw_line.rstrip("\r\n")
        ending = raw_line[len(stripped):] or "\n"
        m = MANIFEST_PIN_LINE_RE.match(stripped.strip())
        if m:
            if old_manifest_sha is not None:
                raise ReleaseError("PIN_DUPLICATE_KEY", "duplicate PODCAST_VM_MANIFEST_SHA256 in external pin file")
            old_val, quote = _strip_optional_quotes(m.group(2))
            if not SHA256_RE.fullmatch(old_val):
                raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", "invalid existing PODCAST_VM_MANIFEST_SHA256 in external pin file")
            old_manifest_sha = old_val
            indent = stripped[: len(stripped) - len(stripped.lstrip())]
            formatted = f"{quote}{new_manifest_sha}{quote}" if quote else new_manifest_sha
            out_lines.append(f"{indent}{m.group(1)}{formatted}{ending}")
        else:
            out_lines.append(raw_line)

    if old_manifest_sha is None:
        raise ReleaseError("PIN_KEY_MISSING", "external pin file missing PODCAST_VM_MANIFEST_SHA256")

    return "".join(out_lines).encode("utf-8"), mode, old_manifest_sha


def _acquire_maintenance_marker(marker_path: Path, tx_id: str, phase: str, target_sha: str) -> None:
    if marker_path.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"maintenance marker must not be a symlink: {marker_path}")
    marker_path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    try:
        fd = os.open(
            str(marker_path),
            os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0),
            0o600,
        )
    except OSError as exc:
        if exc.errno == errno.EEXIST:
            raise ReleaseError(
                "MAINTENANCE_MARKER_ALREADY_PRESENT",
                f"maintenance marker already exists (refusing to overwrite or remove): {marker_path}",
            ) from None
        raise ReleaseError("MARKER_WRITE_FAILED", f"cannot create maintenance marker {marker_path}: {type(exc).__name__}") from None

    payload = (
        json.dumps(
            {
                "schema": "jcv.cd-maintenance-marker/v1",
                "owned_by": MARKER_OWNER_TAG,
                "tx_id": tx_id,
                "phase": phase,
                "target_sha": target_sha,
                "pid": os.getpid(),
                "created_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    ).encode("utf-8")
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(payload)
            stream.flush()
            os.fsync(stream.fileno())
        _fsync_dir(marker_path.parent)
    except BaseException:
        if marker_path.exists() and not marker_path.is_symlink():
            try:
                marker_path.unlink()
            except OSError:
                pass
        raise


def _is_owned_marker(marker_path: Path, expected_tx_id: str | None = None) -> bool:
    if marker_path.is_symlink() or not marker_path.is_file():
        return False
    try:
        data = json.loads(marker_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, ValueError):
        return False
    if not isinstance(data, dict) or data.get("owned_by") != MARKER_OWNER_TAG:
        return False
    if expected_tx_id is not None and data.get("tx_id") != expected_tx_id:
        return False
    return True


def _release_owned_maintenance_marker(marker_path: Path | None, expected_tx_id: str | None = None) -> bool:
    if marker_path is None:
        return False
    if not _is_owned_marker(marker_path, expected_tx_id=expected_tx_id):
        return False
    try:
        marker_path.unlink()
        _fsync_dir(marker_path.parent)
        return True
    except OSError:
        return False


def _running_podcast_lanes(runtime_root: Path, host_cfg: dict, launchd_probe=None) -> list[str]:
    if launchd_probe is not None:
        return list(launchd_probe())
    if host_cfg.get("skip_launchd_check") is True or not _is_prod_runtime_root(runtime_root):
        return []
    uid = os.getuid()
    running: list[str] = []
    for label in LAUNCHD_LANE_JOBS:
        try:
            proc = subprocess.run(
                ["/bin/launchctl", "print", f"gui/{uid}/{label}"],
                capture_output=True,
                text=True,
                timeout=3,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired):
            continue
        if proc.returncode == 0 and re.search(r"\bstate\s*=\s*running\b", proc.stdout):
            running.append(label)
    return running


def _wait_lanes_and_acquire_locks(
    runtime_root: Path,
    host_cfg: dict,
    *,
    wait_sec: float,
    launchd_probe=None,
) -> list[int]:
    deadline = time.monotonic() + max(0.0, float(wait_sec))
    while True:
        running = _running_podcast_lanes(runtime_root, host_cfg, launchd_probe=launchd_probe)
        if running:
            if time.monotonic() >= deadline:
                raise ReleaseError("LANES_STILL_RUNNING", f"podcast lane(s) still running: {', '.join(running)}")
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
                # Re-check running lanes after lock acquisition so we never race a lane startup.
                post_running = _running_podcast_lanes(runtime_root, host_cfg, launchd_probe=launchd_probe)
                if not post_running:
                    return fds
                running = post_running
        except BaseException:
            for open_fd in fds:
                try:
                    fcntl.flock(open_fd, fcntl.LOCK_UN)
                except OSError:
                    pass
                try:
                    os.close(open_fd)
                except OSError:
                    pass
            raise

        for open_fd in fds:
            try:
                fcntl.flock(open_fd, fcntl.LOCK_UN)
            except OSError:
                pass
            try:
                os.close(open_fd)
            except OSError:
                pass

        if time.monotonic() >= deadline:
            if busy_lock is not None:
                raise ReleaseError("RUNTIME_LOCK_BUSY", f"runtime lock held: {busy_lock}")
            raise ReleaseError("LANES_STILL_RUNNING", f"podcast lane(s) still running: {', '.join(running)}")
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


def verify_release_dir(release_dir: Path) -> tuple[bool, str, list[str]]:
    """Verify SHA256SUMS, immutable manifest, and zero symlinks inside `release_dir`."""
    try:
        _assert_real_dir(release_dir, "release_dir")
    except ReleaseError as exc:
        return False, exc.detail, []

    sums_path = release_dir / "SHA256SUMS"
    if sums_path.is_symlink() or not sums_path.is_file():
        return False, f"missing or invalid SHA256SUMS: {sums_path}", []

    try:
        lines = sums_path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError) as exc:
        return False, f"unreadable SHA256SUMS: {type(exc).__name__}", []

    expected: dict[str, str] = {}
    for idx, line in enumerate(lines, 1):
        if not line.strip():
            continue
        parts = line.split("  ", 1)
        if len(parts) != 2 or not SHA256_RE.fullmatch(parts[0]):
            return False, f"malformed SHA256SUMS line {idx}", []
        rel = parts[1]
        if rel in expected:
            return False, f"duplicate SHA256SUMS entry: {rel}", []
        expected[rel] = parts[0]

    if not expected:
        return False, "SHA256SUMS has no entries", []

    release_real = release_dir.resolve()
    for rel, exp_hash in expected.items():
        try:
            _validate_rel_path(rel, "SHA256SUMS")
        except ReleaseError as exc:
            return False, exc.detail, []
        target = release_dir / rel
        if target.is_symlink() or not target.is_file():
            return False, f"missing or symlinked release file: {rel}", []
        if not target.resolve().is_relative_to(release_real):
            return False, f"path escapes release_dir: {rel}", []
        actual = _file_sha256(target)
        if actual != exp_hash:
            return False, f"checksum mismatch: {rel}", []

    try:
        _, manifest_map = _load_vm_manifest(release_dir, check_hashes=True)
        external_inputs = _load_external_inputs(release_dir)
        _assert_manifest_boundary(manifest_map, external_inputs)
    except ReleaseError as exc:
        return False, exc.detail, []

    actual_regular: set[str] = set()
    for root_str, dirs, filenames in os.walk(str(release_dir), followlinks=False):
        root_p = Path(root_str)
        if ".git" in dirs:
            return False, f".git directory forbidden inside release: {release_dir}", []
        for dname in dirs:
            dpath = root_p / dname
            if dpath.is_symlink():
                return False, f"symlink directory forbidden inside release: {dpath.relative_to(release_dir).as_posix()}", []
        for fname in filenames:
            if fname == ".git":
                return False, f".git file forbidden inside release: {release_dir}", []
            fpath = root_p / fname
            rel_f = fpath.relative_to(release_dir).as_posix()
            if fpath.is_symlink():
                return False, f"symlink file forbidden inside release: {rel_f}", []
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
    target = Path(raw_target)
    if not target.is_absolute():
        target = (link_path.parent / target).resolve()
    else:
        target = Path(os.path.realpath(target))
    releases_real = (runtime_root / "releases").resolve()
    if target.parent != releases_real or not SHA40_RE.fullmatch(target.name):
        raise ReleaseError("UNMIGRATED_RUNTIME_ROOT", f"current symlink must point to releases/<40-hex>: {target}")
    _assert_real_dir(target, "active release directory")
    return target.name, target


def _verify_live_parity(runtime_root: Path, release_dir: Path, pin_file: Path | None) -> tuple[str, str]:
    """Assert live `<runtime_root>` manifest files & PODCAST_VM_MANIFEST_SHA256 match `release_dir`."""
    rel_manifest_bytes = (release_dir / VM_MANIFEST_REL).read_bytes()
    live_manifest_path = runtime_root / VM_MANIFEST_REL
    _assert_regular_file(live_manifest_path, f"live {VM_MANIFEST_REL}")
    if live_manifest_path.read_bytes() != rel_manifest_bytes:
        raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"live {VM_MANIFEST_REL} differs from release {release_dir.name[:12]}")

    _, manifest_map = _load_vm_manifest(release_dir, check_hashes=True)
    for rel, expected_sha in manifest_map.items():
        live_file = runtime_root / rel
        if live_file.is_symlink() or not live_file.is_file():
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"live file missing or symlinked: {rel}")
        actual_sha = _file_sha256(live_file)
        if actual_sha != expected_sha:
            raise ReleaseError(
                "LIVE_RUNTIME_DRIFT_DETECTED",
                f"live drift at {rel} (expected {expected_sha[:12]}, got {actual_sha[:12]})",
            )

    rel_meta = _load_json_regular(release_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
    manifest_sha = hashlib.sha256(rel_manifest_bytes).hexdigest()
    config_sha = _file_sha256(runtime_root / LOCAL_CONFIG_REL)
    if rel_meta.get("vm_runtime_manifest_sha256") != manifest_sha:
        raise ReleaseError("RELEASE_PIN_MISMATCH", "release metadata vm_runtime_manifest_sha256 != release manifest")
    if rel_meta.get("vm_config_sha256") != config_sha:
        raise ReleaseError("RELEASE_PIN_MISMATCH", "release metadata vm_config_sha256 != live .podcast-local.json")

    if pin_file is not None:
        ext_manifest_sha = _read_manifest_pin_sha(pin_file, "external pin file")
        if ext_manifest_sha != manifest_sha:
            raise ReleaseError("EXTERNAL_PIN_MISMATCH", "external PODCAST_VM_MANIFEST_SHA256 does not match release")

    return manifest_sha, config_sha


def _journal_root(runtime_root: Path) -> Path:
    return runtime_root / JOURNAL_DIR_NAME


def _journal_latest_path(runtime_root: Path) -> Path:
    return _journal_root(runtime_root) / "latest.json"


def _load_latest_journal(runtime_root: Path) -> tuple[dict | None, Path | None]:
    latest_path = _journal_latest_path(runtime_root)
    if not latest_path.exists() and not latest_path.is_symlink():
        return None, None
    latest = _load_json_regular(latest_path, f"{JOURNAL_DIR_NAME}/latest.json")
    tx_id = latest.get("tx_id")
    if not isinstance(tx_id, str) or not re.fullmatch(r"[A-Za-z0-9._-]+", tx_id):
        raise ReleaseError("INVALID_JOURNAL", f"invalid tx_id in latest.json: {tx_id!r}")
    jpath = _journal_root(runtime_root) / f"tx-{tx_id}" / "journal.json"
    if not jpath.exists():
        return None, None
    return _load_json_regular(jpath, f"{JOURNAL_DIR_NAME}/tx-{tx_id}/journal.json"), jpath


def _check_no_incomplete_journal(runtime_root: Path) -> None:
    journal, _ = _load_latest_journal(runtime_root)
    if journal is None:
        return
    if journal.get("state") in INCOMPLETE_JOURNAL_STATES:
        raise ReleaseError(
            "INCOMPLETE_TRANSACTION_PRESENT",
            f"incomplete CD journal tx={journal.get('tx_id')} state={journal.get('state')} failed_step={journal.get('failed_step')}; run rollback first",
        )


def _prune_old_journals(runtime_root: Path, keep: int = 5) -> None:
    jroot = _journal_root(runtime_root)
    if not jroot.is_dir():
        return
    tx_dirs: list[tuple[float, str, Path]] = []
    for entry in jroot.iterdir():
        if entry.is_symlink() or not entry.is_dir() or not entry.name.startswith("tx-"):
            continue
        try:
            mtime = entry.stat().st_mtime
        except OSError:
            continue
        tx_dirs.append((mtime, entry.name, entry))
    tx_dirs.sort(key=lambda item: (-item[0], item[1]))
    for _, _, dir_path in tx_dirs[max(1, keep):]:
        shutil.rmtree(str(dir_path), ignore_errors=True)


def _backup_live_file(
    runtime_root: Path,
    rel: str,
    backup_dir: Path,
    idx: int,
    *,
    allow_missing: bool = False,
) -> dict:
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
    mode = os.stat(str(live_f)).st_mode & 0o777
    sha = hashlib.sha256(data).hexdigest()
    bk_name = f"b{idx:04d}.bin"
    _atomic_write_bytes(backup_dir / bk_name, data, 0o600)
    return {
        "rel": rel,
        "existed": True,
        "backup_file": bk_name,
        "mode": mode,
        "sha256": sha,
    }


def _restore_backed_up_file(runtime_root: Path, backup_dir: Path, entry: dict) -> None:
    rel = entry["rel"]
    _validate_rel_path(rel, "journal backup rel")
    dst = runtime_root / rel
    _assert_no_symlink_ancestors(dst, runtime_root)
    if dst.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"cannot restore onto symlink: {rel}")
    if entry.get("existed") is False:
        if dst.is_file():
            dst.unlink()
            _fsync_dir(dst.parent)
        return
    bk_path = backup_dir / entry["backup_file"]
    _assert_regular_file(bk_path, f"backup file {entry['backup_file']}")
    data = bk_path.read_bytes()
    if hashlib.sha256(data).hexdigest() != entry["sha256"]:
        raise ReleaseError("BACKUP_CORRUPT", f"backup checksum mismatch for {rel}")
    _atomic_write_bytes(dst, data, int(entry["mode"]) & 0o777)


def cmd_preflight(
    source_dir: Path,
    runtime_root: Path,
    *,
    prev_sha: str = "",
    pin_file_arg: str | None = None,
    maintenance_marker_arg: str | None = None,
    require_migrated: bool = True,
    allow_maintenance_marker: bool = False,
) -> dict:
    if sys.version_info < (3, 9):
        raise ReleaseError("UNSUPPORTED_PYTHON", f"Python 3.9+ required, got {sys.version.split()[0]}")

    _assert_real_dir(source_dir, "source_dir")
    _assert_real_dir(runtime_root, "runtime_root")

    marker_path = _resolve_maintenance_marker(runtime_root, maintenance_marker_arg)
    if not allow_maintenance_marker and (marker_path.exists() or marker_path.is_symlink()):
        raise ReleaseError(
            "MAINTENANCE_MARKER_ALREADY_PRESENT",
            f"maintenance marker present (refusing deploy): {marker_path}",
        )

    _check_no_incomplete_journal(runtime_root)

    _, manifest_map = _load_vm_manifest(source_dir, check_hashes=True)
    external_inputs = _load_external_inputs(source_dir)
    _assert_manifest_boundary(manifest_map, external_inputs)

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
        current_link = runtime_root / "current"
        active_sha, active_dir = _active_release_from_link(current_link, runtime_root)
        if prev_sha and active_sha != prev_sha:
            raise ReleaseError(
                "LIVE_SHA_MISMATCH_PREV_SHA",
                f"live current points to {active_sha}, expected prev_sha {prev_sha}",
            )
        rel_manifest = _load_json_regular(active_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
        if rel_manifest.get("sha") != active_sha:
            raise ReleaseError(
                "LIVE_RUNTIME_DRIFT_DETECTED",
                f"{RELEASE_MANIFEST_FILENAME} sha {rel_manifest.get('sha')!r} != active {active_sha}",
            )
        ok, err, _ = verify_release_dir(active_dir)
        if not ok:
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", err)
        _verify_live_parity(runtime_root, active_dir, pin_file)

    return {
        "ok": True,
        "phase": "preflight",
        "python": sys.version.split()[0],
        "source_dir": str(source_dir),
        "runtime_root": str(runtime_root),
        "active_sha": active_sha,
        "manifest_files": len(manifest_map),
    }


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


def cmd_prepare(
    source_dir: Path,
    runtime_root: Path,
    release_dir: Path,
    sha: str,
    *,
    repo: str = "qw2811569/jcv-podcast",
    branch: str = "release/p3-drive-flow-v3",
    component: str = "podcast-runtime",
) -> dict:
    if not SHA40_RE.fullmatch(sha):
        raise ReleaseError("INVALID_SHA", f"sha must be 40-char lowercase hex, got {sha!r}")

    _assert_real_dir(source_dir, "source_dir")
    _assert_real_dir(runtime_root, "runtime_root")

    if release_dir.is_symlink() or release_dir.exists():
        raise ReleaseError("RELEASE_EXISTS", f"immutable release_dir already exists: {release_dir}")

    releases_parent = release_dir.parent
    if releases_parent.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"releases parent must not be a symlink: {releases_parent}")
    releases_parent.mkdir(parents=True, exist_ok=True, mode=0o755)

    manifest_doc, manifest_map = _load_vm_manifest(source_dir, check_hashes=True)
    external_inputs = _load_external_inputs(source_dir)
    _assert_manifest_boundary(manifest_map, external_inputs)

    host_cfg = _load_host_config(runtime_root)
    local_cfg_src = runtime_root / LOCAL_CONFIG_REL
    local_cfg = _load_json_regular(local_cfg_src, f"live {LOCAL_CONFIG_REL}")
    if local_cfg.get("mode") != "production-vm":
        raise ReleaseError("VM_RUNTIME_MODE_MISMATCH", f"expected production-vm, got {local_cfg.get('mode')!r}")
    local_bytes = local_cfg_src.read_bytes()

    staging_dir = releases_parent / f".staging-{sha[:12]}-{os.getpid()}-{secrets.token_hex(4)}"
    staging_dir.mkdir(parents=False, exist_ok=False, mode=0o755)
    try:
        for rel in sorted(manifest_map):
            src_f = source_dir / rel
            dst_f = staging_dir / rel
            dst_f.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
            shutil.copyfile(str(src_f), str(dst_f))
            src_mode = os.stat(str(src_f)).st_mode
            os.chmod(str(dst_f), 0o755 if (src_mode & 0o111) else 0o644)

        for rel, mode in RELEASE_WRAPPER_FILES:
            src_f = source_dir / rel
            _assert_regular_file(src_f, f"source {rel}")
            dst_f = staging_dir / rel
            dst_f.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
            shutil.copyfile(str(src_f), str(dst_f))
            os.chmod(str(dst_f), mode)

        contract_dst = staging_dir / DRIVE_CONTRACT_REL
        if contract_dst.exists():
            rendered_contract = _render_drive_contract(contract_dst.read_bytes(), runtime_root, host_cfg)
            if rendered_contract != contract_dst.read_bytes():
                _atomic_write_bytes(contract_dst, rendered_contract, 0o644)

        new_rows = []
        for row in manifest_doc["files"]:
            rel = row["path"]
            new_rows.append({"path": rel, "sha256": _file_sha256(staging_dir / rel)})
        new_manifest = dict(manifest_doc)
        new_manifest["files"] = new_rows
        manifest_bytes = (json.dumps(new_manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        if manifest_bytes != (source_dir / VM_MANIFEST_REL).read_bytes() or not (staging_dir / VM_MANIFEST_REL).exists():
            _atomic_write_bytes(staging_dir / VM_MANIFEST_REL, manifest_bytes, 0o644)

        manifest_sha = hashlib.sha256((staging_dir / VM_MANIFEST_REL).read_bytes()).hexdigest()
        config_sha = hashlib.sha256(local_bytes).hexdigest()

        rel_manifest_doc = {
            "schema": "jcv.release-manifest/v1",
            "repo": repo,
            "release_branch": branch,
            "component": component,
            "sha": sha,
            "vm_runtime_manifest_sha256": manifest_sha,
            "vm_config_sha256": config_sha,
        }
        _atomic_write_json(staging_dir / RELEASE_MANIFEST_FILENAME, rel_manifest_doc, mode=0o644)

        regular_files: list[Path] = []
        for r, dirs, fnames in os.walk(str(staging_dir), followlinks=False):
            rp = Path(r)
            dirs.sort()
            for fn in sorted(fnames):
                fp = rp / fn
                if fp.relative_to(staging_dir).as_posix() == "SHA256SUMS":
                    continue
                regular_files.append(fp)
        regular_files.sort()

        sum_lines = [f"{_file_sha256(fp)}  {fp.relative_to(staging_dir).as_posix()}" for fp in regular_files]
        _atomic_write_bytes(staging_dir / "SHA256SUMS", ("\n".join(sum_lines) + "\n").encode("utf-8"), 0o644)

        ok, err, _ = verify_release_dir(staging_dir)
        if not ok:
            raise ReleaseError("STAGING_VERIFY_FAILED", err)

        os.chmod(str(staging_dir), 0o755)
        os.rename(str(staging_dir), str(release_dir))
        _fsync_dir(releases_parent)
    except BaseException:
        if staging_dir.exists() or staging_dir.is_symlink():
            shutil.rmtree(str(staging_dir), ignore_errors=True)
        raise

    return {
        "ok": True,
        "phase": "prepare",
        "sha": sha,
        "release_dir": str(release_dir),
        "vm_runtime_manifest_sha256": manifest_sha,
        "vm_config_sha256": config_sha,
        "regular_files": len(regular_files),
    }


def _default_lock_wait_sec(runtime_root: Path, host_cfg: dict, arg_wait: float | None, *, minimum: float = 0.0) -> float:
    if arg_wait is not None:
        return max(minimum, float(arg_wait))
    cfg_val = host_cfg.get("lock_wait_sec")
    if cfg_val is not None:
        return max(minimum, float(cfg_val))
    base = 10.0 if _is_prod_runtime_root(runtime_root) else 0.0
    return max(minimum, base)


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
    _inject_fail_step: str | None = None,
) -> dict:
    """Guarded Option 1 activation: marker -> wait/locks -> verify live parity -> backup+journal -> code -> manifest -> pin -> current."""
    _assert_real_dir(runtime_root, "runtime_root")
    _assert_real_dir(target_dir, "target release_dir")

    ok, err, verified = verify_release_dir(target_dir)
    if not ok:
        raise ReleaseError("TARGET_VERIFY_FAILED", f"cannot activate unverified release {target_dir}: {err}")

    rel_manifest = _load_json_regular(target_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
    target_sha = rel_manifest.get("sha")
    if not isinstance(target_sha, str) or not SHA40_RE.fullmatch(target_sha) or target_dir.name != target_sha:
        raise ReleaseError("INVALID_RELEASE_MANIFEST", f"release sha mismatch for {target_dir}")

    _, target_map = _load_vm_manifest(target_dir, check_hashes=True)
    target_ext_inputs = _load_external_inputs(target_dir)
    _assert_manifest_boundary(target_map, target_ext_inputs)

    target_manifest_bytes = (target_dir / VM_MANIFEST_REL).read_bytes()
    target_manifest_sha = hashlib.sha256(target_manifest_bytes).hexdigest()
    live_cfg_path = runtime_root / LOCAL_CONFIG_REL
    _assert_regular_file(live_cfg_path, f"live {LOCAL_CONFIG_REL}")
    if rel_manifest.get("vm_runtime_manifest_sha256") != target_manifest_sha:
        raise ReleaseError("RELEASE_PIN_MISMATCH", "target vm_runtime_manifest_sha256 mismatch")
    if rel_manifest.get("vm_config_sha256") != _file_sha256(live_cfg_path):
        raise ReleaseError("RELEASE_PIN_MISMATCH", "target vm_config_sha256 does not match live .podcast-local.json")

    _check_no_incomplete_journal(runtime_root)

    host_cfg = _load_host_config(runtime_root)
    marker_path = _resolve_maintenance_marker(runtime_root, maintenance_marker_arg)
    tx_id = f"{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}-{os.getpid()}-{secrets.token_hex(4)}"

    # Rule 1: Always place .qop28-maintenance FIRST; refuse and never touch an operator's existing marker.
    _acquire_maintenance_marker(marker_path, tx_id, "activate", target_sha)

    lock_fds: list[int] = []
    mutated = False
    current_step = "prechecks"
    journal_path: Path | None = None
    journal: dict | None = None
    try:
        wait_budget = _default_lock_wait_sec(runtime_root, host_cfg, lock_wait_sec)
        lock_fds = _wait_lanes_and_acquire_locks(runtime_root, host_cfg, wait_sec=wait_budget, launchd_probe=launchd_probe)

        active_sha, prev_release_dir = _active_release_from_link(link_path, runtime_root)
        if prev_sha and active_sha != prev_sha:
            raise ReleaseError("LIVE_SHA_MISMATCH_PREV_SHA", f"live current points to {active_sha}, expected prev_sha {prev_sha}")

        prev_ok, prev_err, _ = verify_release_dir(prev_release_dir)
        if not prev_ok:
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", f"previous active release invalid: {prev_err}")

        pin_file = _resolve_pin_file(runtime_root, pin_file_arg)
        prev_manifest_sha, _ = _verify_live_parity(runtime_root, prev_release_dir, pin_file)

        _, prev_map = _load_vm_manifest(prev_release_dir, check_hashes=False)
        live_ext_inputs = _load_external_inputs(runtime_root)
        combined_ext = target_ext_inputs | live_ext_inputs
        _assert_manifest_boundary(target_map, combined_ext)
        _assert_manifest_boundary(prev_map, combined_ext)

        # Compute added, replaced, and removed manifest files (strictly bounded away from external inputs).
        added_files: list[str] = []
        to_backup_replaced: list[str] = []
        for rel in sorted(target_map):
            dst_f = runtime_root / rel
            _assert_no_symlink_ancestors(dst_f, runtime_root)
            if dst_f.is_symlink():
                raise ReleaseError("UNSAFE_SYMLINK", f"live destination is a symlink: {rel}")
            if dst_f.exists():
                if not dst_f.is_file():
                    raise ReleaseError("UNSAFE_DESTINATION", f"live destination is not a regular file: {rel}")
                to_backup_replaced.append(rel)
            else:
                added_files.append(rel)

        removed_rels = sorted(
            rel for rel in (set(prev_map) - set(target_map)) if not _is_forbidden_projection_rel(rel, combined_ext)
        )

        prepared_pin: tuple[bytes, int, str] | None = None
        if pin_file is not None:
            prepared_pin = _prepare_manifest_pin_update(pin_file, target_manifest_sha)

        # Create transaction journal + byte-for-byte backups with exact file modes BEFORE any mutation.
        tx_dir = _journal_root(runtime_root) / f"tx-{tx_id}"
        backup_dir = tx_dir / "backups"
        backup_dir.mkdir(parents=True, exist_ok=False, mode=0o700)
        journal_path = tx_dir / "journal.json"

        replaced_backups: list[dict] = []
        removed_backups: list[dict] = []
        bk_idx = 1
        for rel in to_backup_replaced:
            replaced_backups.append(_backup_live_file(runtime_root, rel, backup_dir, bk_idx))
            bk_idx += 1
        for rel in removed_rels:
            rec = _backup_live_file(runtime_root, rel, backup_dir, bk_idx, allow_missing=True)
            if rec.get("existed"):
                removed_backups.append(rec)
                bk_idx += 1

        manifest_backup = _backup_live_file(runtime_root, VM_MANIFEST_REL, backup_dir, bk_idx)
        bk_idx += 1
        ext_inputs_backup = _backup_live_file(runtime_root, EXTERNAL_INPUTS_REL, backup_dir, bk_idx, allow_missing=True)
        bk_idx += 1

        journal = {
            "schema": "jcv.cd-journal/v1",
            "tx_id": tx_id,
            "phase": "activate",
            "state": "BACKUP_DONE",
            "failed_step": None,
            "error": None,
            "from_sha": active_sha,
            "from_release_dir": str(prev_release_dir),
            "target_sha": target_sha,
            "target_release_dir": str(target_dir),
            "marker_path": str(marker_path),
            "marker_owned": True,
            "added_files": added_files,
            "replaced_files": replaced_backups,
            "removed_files": removed_backups,
            "manifest_backup": manifest_backup,
            "external_inputs_backup": ext_inputs_backup,
            "pin_file": str(pin_file) if pin_file is not None else None,
            "prev_manifest_pin_sha256": prepared_pin[2] if prepared_pin is not None else prev_manifest_sha,
            "target_manifest_pin_sha256": target_manifest_sha,
            "updated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        _atomic_write_json(journal_path, journal, mode=0o600)
        _atomic_write_json(
            _journal_latest_path(runtime_root),
            {"schema": "jcv.cd-journal-latest/v1", "tx_id": tx_id},
            mode=0o600,
        )

        # ---- MUTATION PHASE BEGINS: failures from here on MUST keep .qop28-maintenance up! ----
        mutated = True

        # Step 1: code files (+ runtime-external-inputs.json policy) -> delete removed files
        current_step = "code"
        projected = 0
        for rel in sorted(target_map):
            src_f = target_dir / rel
            dst_f = runtime_root / rel
            mode = 0o755 if (os.stat(str(src_f)).st_mode & 0o111) else 0o644
            _atomic_write_bytes(dst_f, src_f.read_bytes(), mode)
            projected += 1
            if _inject_fail_step == "code" and projected == 1:
                raise ReleaseError("INJECTED_FAILURE", "injected failure at code step")

        if (target_dir / EXTERNAL_INPUTS_REL).is_file():
            _atomic_write_bytes(
                runtime_root / EXTERNAL_INPUTS_REL,
                (target_dir / EXTERNAL_INPUTS_REL).read_bytes(),
                0o644,
            )

        removed_done: list[str] = []
        for rel in removed_rels:
            dst_f = runtime_root / rel
            if dst_f.is_file() and not dst_f.is_symlink():
                dst_f.unlink()
                _fsync_dir(dst_f.parent)
                removed_done.append(rel)

        journal["state"] = "CODE_PROJECTED"
        journal["updated_at_utc"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        _atomic_write_json(journal_path, journal, mode=0o600)

        # Step 2: deploy/vm-runtime-manifest.json
        current_step = "manifest"
        if _inject_fail_step == "manifest":
            raise ReleaseError("INJECTED_FAILURE", "injected failure at manifest step")
        _atomic_write_bytes(runtime_root / VM_MANIFEST_REL, target_manifest_bytes, 0o644)
        journal["state"] = "MANIFEST_UPDATED"
        journal["updated_at_utc"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        _atomic_write_json(journal_path, journal, mode=0o600)

        # Step 3: external pin (ONLY PODCAST_VM_MANIFEST_SHA256 line)
        current_step = "pin"
        if _inject_fail_step == "pin":
            raise ReleaseError("INJECTED_FAILURE", "injected failure at pin step")
        pin_updated = False
        if pin_file is not None and prepared_pin is not None:
            _atomic_write_bytes(pin_file, prepared_pin[0], prepared_pin[1])
            pin_updated = True
        journal["state"] = "PIN_UPDATED"
        journal["updated_at_utc"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        _atomic_write_json(journal_path, journal, mode=0o600)

        # Step 4: current symlink
        current_step = "current"
        if _inject_fail_step == "current":
            raise ReleaseError("INJECTED_FAILURE", "injected failure at current step")
        _atomic_symlink(target_dir, link_path)
        journal["state"] = "COMPLETED"
        journal["updated_at_utc"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        _atomic_write_json(journal_path, journal, mode=0o600)

        # Only remove our own maintenance marker after ALL switch steps complete cleanly.
        _release_owned_maintenance_marker(marker_path, expected_tx_id=tx_id)
        _prune_old_journals(runtime_root, keep=5)
    except BaseException as exc:
        if mutated and journal is not None and journal_path is not None:
            journal["state"] = "FAILED"
            journal["failed_step"] = current_step
            journal["error"] = f"{type(exc).__name__}: {exc}"
            journal["updated_at_utc"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
            try:
                _atomic_write_json(journal_path, journal, mode=0o600)
            except OSError:
                pass
            # Deliberately leave .qop28-maintenance in place so lanes stay paused!
        else:
            _release_owned_maintenance_marker(marker_path, expected_tx_id=tx_id)
        raise
    finally:
        _release_runtime_locks(lock_fds)

    return {
        "ok": True,
        "phase": "activate",
        "tx_id": tx_id,
        "sha": target_sha,
        "from_sha": active_sha,
        "link": str(link_path),
        "target": str(target_dir),
        "verified_files": len(verified),
        "projected_files": projected,
        "added_files": added_files,
        "removed_files": removed_done,
        "pin_updated": pin_updated,
    }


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
    """Restore previous release using journal+backups (or `prev_release_dir` fallback); never read broken release."""
    _assert_real_dir(runtime_root, "runtime_root")
    _assert_real_dir(target_dir, "target release_dir")

    ok, err, _ = verify_release_dir(target_dir)
    if not ok:
        raise ReleaseError("ROLLBACK_TARGET_INVALID", f"cannot rollback to unverified release {target_dir}: {err}")

    rel_meta = _load_json_regular(target_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
    target_sha = rel_meta.get("sha")
    if not isinstance(target_sha, str) or not SHA40_RE.fullmatch(target_sha) or target_dir.name != target_sha:
        raise ReleaseError("INVALID_RELEASE_MANIFEST", f"release sha mismatch for {target_dir}")

    _, target_map = _load_vm_manifest(target_dir, check_hashes=True)
    target_ext_inputs = _load_external_inputs(target_dir)
    _assert_manifest_boundary(target_map, target_ext_inputs)

    host_cfg = _load_host_config(runtime_root)
    journal, journal_path = _load_latest_journal(runtime_root)
    matching_journal: dict | None = None
    if (
        journal is not None
        and journal_path is not None
        and journal.get("from_sha") == target_sha
        and journal.get("state") in (
            "BACKUP_DONE",
            "CODE_PROJECTED",
            "MANIFEST_UPDATED",
            "PIN_UPDATED",
            "CURRENT_SWITCHED",
            "COMPLETED",
            "FAILED",
        )
    ):
        matching_journal = journal

    marker_path = _resolve_maintenance_marker(runtime_root, maintenance_marker_arg)
    marker_tx_id: str | None = None
    if (
        matching_journal is not None
        and matching_journal.get("marker_owned") is True
        and isinstance(matching_journal.get("marker_path"), str)
    ):
        j_marker = Path(matching_journal["marker_path"])
        if _is_owned_marker(j_marker, expected_tx_id=matching_journal.get("tx_id")):
            marker_path = j_marker
            marker_tx_id = matching_journal["tx_id"]

    if marker_tx_id is None:
        marker_tx_id = f"rb-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}-{os.getpid()}-{secrets.token_hex(4)}"
        _acquire_maintenance_marker(marker_path, marker_tx_id, "rollback", target_sha)

    lock_fds: list[int] = []
    restored_files = 0
    deleted_added: list[str] = []
    used_journal = False
    try:
        wait_budget = _default_lock_wait_sec(runtime_root, host_cfg, lock_wait_sec, minimum=3.0)
        lock_fds = _wait_lanes_and_acquire_locks(runtime_root, host_cfg, wait_sec=wait_budget, launchd_probe=launchd_probe)

        pin_file = _resolve_pin_file(runtime_root, pin_file_arg)

        if matching_journal is not None and journal_path is not None:
            used_journal = True
            backup_dir = journal_path.parent / "backups"
            _assert_real_dir(backup_dir, "journal backup dir")

            live_ext_inputs = _load_external_inputs(runtime_root)
            protected_ext = target_ext_inputs | live_ext_inputs

            for entry in matching_journal.get("replaced_files", []):
                if _is_forbidden_projection_rel(entry["rel"], protected_ext):
                    raise ReleaseError("MANIFEST_POLICY_OVERLAP", f"refusing restore into protected path: {entry['rel']}")
                _restore_backed_up_file(runtime_root, backup_dir, entry)
                restored_files += 1

            for entry in matching_journal.get("removed_files", []):
                if _is_forbidden_projection_rel(entry["rel"], protected_ext):
                    raise ReleaseError("MANIFEST_POLICY_OVERLAP", f"refusing restore into protected path: {entry['rel']}")
                _restore_backed_up_file(runtime_root, backup_dir, entry)
                restored_files += 1

            for rel in matching_journal.get("added_files", []):
                _validate_rel_path(rel, "journal added_files")
                if _is_forbidden_projection_rel(rel, protected_ext):
                    continue
                dst = runtime_root / rel
                if dst.is_file() and not dst.is_symlink():
                    dst.unlink()
                    _fsync_dir(dst.parent)
                    deleted_added.append(rel)

            ext_bk = matching_journal.get("external_inputs_backup")
            if isinstance(ext_bk, dict) and ext_bk.get("rel") == EXTERNAL_INPUTS_REL:
                _restore_backed_up_file(runtime_root, backup_dir, ext_bk)

            manifest_bk = matching_journal.get("manifest_backup")
            if not isinstance(manifest_bk, dict) or manifest_bk.get("rel") != VM_MANIFEST_REL:
                raise ReleaseError("INVALID_JOURNAL", "journal missing manifest_backup")
            _restore_backed_up_file(runtime_root, backup_dir, manifest_bk)

            restore_pin_sha = str(
                matching_journal.get("prev_manifest_pin_sha256")
                or hashlib.sha256((target_dir / VM_MANIFEST_REL).read_bytes()).hexdigest()
            )
            if pin_file is not None:
                pin_bytes, pin_mode, _ = _prepare_manifest_pin_update(pin_file, restore_pin_sha)
                _atomic_write_bytes(pin_file, pin_bytes, pin_mode)

            _atomic_symlink(target_dir, link_path)
            _verify_live_parity(runtime_root, target_dir, pin_file)

            matching_journal["state"] = "ROLLED_BACK"
            matching_journal["rolled_back_at_utc"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
            _atomic_write_json(journal_path, matching_journal, mode=0o600)
        else:
            # Fallback if no matching journal exists: project strictly from verified `prev_release_dir`.
            for rel in sorted(target_map):
                src_f = target_dir / rel
                dst_f = runtime_root / rel
                _assert_no_symlink_ancestors(dst_f, runtime_root)
                if dst_f.is_symlink():
                    raise ReleaseError("UNSAFE_SYMLINK", f"live destination is a symlink: {rel}")
                mode = 0o755 if (os.stat(str(src_f)).st_mode & 0o111) else 0o644
                _atomic_write_bytes(dst_f, src_f.read_bytes(), mode)
                restored_files += 1

            if (target_dir / EXTERNAL_INPUTS_REL).is_file():
                _atomic_write_bytes(
                    runtime_root / EXTERNAL_INPUTS_REL,
                    (target_dir / EXTERNAL_INPUTS_REL).read_bytes(),
                    0o644,
                )
            target_manifest_bytes = (target_dir / VM_MANIFEST_REL).read_bytes()
            _atomic_write_bytes(runtime_root / VM_MANIFEST_REL, target_manifest_bytes, 0o644)

            restore_pin_sha = hashlib.sha256(target_manifest_bytes).hexdigest()
            if pin_file is not None:
                pin_bytes, pin_mode, _ = _prepare_manifest_pin_update(pin_file, restore_pin_sha)
                _atomic_write_bytes(pin_file, pin_bytes, pin_mode)

            _atomic_symlink(target_dir, link_path)
            _verify_live_parity(runtime_root, target_dir, pin_file)

        _release_owned_maintenance_marker(marker_path, expected_tx_id=marker_tx_id)
    finally:
        _release_runtime_locks(lock_fds)

    return {
        "ok": True,
        "phase": "rollback",
        "sha": target_sha,
        "link": str(link_path),
        "target": str(target_dir),
        "used_journal": used_journal,
        "restored_files": restored_files,
        "deleted_added_files": deleted_added,
    }


def _resolve_node_bin(runtime_root: Path, host_cfg: dict, node_bin_arg: str | None) -> str:
    candidates: list[str] = []
    if node_bin_arg:
        candidates.append(node_bin_arg)
    if isinstance(host_cfg.get("node_binary"), str) and host_cfg["node_binary"]:
        candidates.append(host_cfg["node_binary"])
    contract_path = runtime_root / DRIVE_CONTRACT_REL
    if contract_path.is_file() and not contract_path.is_symlink():
        try:
            contract = json.loads(contract_path.read_text(encoding="utf-8"))
            if isinstance(contract.get("node_binary"), str) and contract["node_binary"]:
                candidates.append(contract["node_binary"])
        except (OSError, ValueError):
            pass
    which_node = shutil.which("node")
    if which_node:
        candidates.append(which_node)
    candidates.extend([
        os.path.expanduser("~/.nvm/versions/node/v24.13.1/bin/node"),
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
    ])
    for item in candidates:
        if item and os.path.isfile(item) and os.access(item, os.X_OK):
            return item
    raise ReleaseError("NODE_BINARY_NOT_FOUND", "unable to locate executable node binary for healthcheck")


def _resolve_python_bin(host_cfg: dict, python_bin_arg: str | None) -> str:
    candidates: list[str] = []
    if python_bin_arg:
        candidates.append(python_bin_arg)
    if isinstance(host_cfg.get("python_binary"), str) and host_cfg["python_binary"]:
        candidates.append(host_cfg["python_binary"])
    candidates.extend([
        "/opt/homebrew/bin/python3",
        shutil.which("python3") or "",
        sys.executable,
    ])
    for item in candidates:
        if item and os.path.isfile(item) and os.access(item, os.X_OK):
            return item
    raise ReleaseError("PYTHON_BINARY_NOT_FOUND", "unable to locate executable python3 binary for healthcheck")


def cmd_healthcheck(
    runtime_root: Path,
    expected_sha: str,
    link_path: Path,
    *,
    pin_file_arg: str | None = None,
    maintenance_marker_arg: str | None = None,
    node_bin_arg: str | None = None,
    python_bin_arg: str | None = None,
    timeout_sec: float = DEFAULT_HEALTHCHECK_TIMEOUT_SEC,
    allow_maintenance_marker: bool = False,
) -> dict:
    if not SHA40_RE.fullmatch(expected_sha):
        raise ReleaseError("INVALID_SHA", f"expected_sha must be 40-char hex, got {expected_sha!r}")
    if float(timeout_sec) <= 0:
        raise ReleaseError("INVALID_TIMEOUT", f"timeout_sec must be positive, got {timeout_sec!r}")

    _assert_real_dir(runtime_root, "runtime_root")
    marker_path = _resolve_maintenance_marker(runtime_root, maintenance_marker_arg)
    if not allow_maintenance_marker and (marker_path.exists() or marker_path.is_symlink()):
        raise ReleaseError("MAINTENANCE_MARKER_PRESENT", f"maintenance marker still present during healthcheck: {marker_path}")
    if not allow_maintenance_marker:
        _check_no_incomplete_journal(runtime_root)

    active_sha, active_dir = _active_release_from_link(link_path, runtime_root)
    if active_sha != expected_sha:
        raise ReleaseError("ACTIVE_SHA_MISMATCH", f"current points to {active_sha}, expected {expected_sha}")

    rel_manifest = _load_json_regular(active_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
    if rel_manifest.get("sha") != expected_sha:
        raise ReleaseError("RELEASE_MANIFEST_SHA_MISMATCH", f"{RELEASE_MANIFEST_FILENAME} sha mismatch")

    ok, err, _ = verify_release_dir(active_dir)
    if not ok:
        raise ReleaseError("HEALTHCHECK_VERIFY_FAILED", err)

    pin_file = _resolve_pin_file(runtime_root, pin_file_arg)
    manifest_sha, config_sha = _verify_live_parity(runtime_root, active_dir, pin_file)

    _validate_bash_syntax(runtime_root / "podcast/tools/post-close-trigger.sh", "live post-close-trigger.sh")
    _validate_bash_syntax(runtime_root / "podcast/tools/podcast-release-trigger.sh", "live podcast-release-trigger.sh")
    _validate_python_syntax(runtime_root / "podcast/tools/run-drive-receive-tick.py", "live run-drive-receive-tick.py")

    local_cfg = _load_json_regular(runtime_root / LOCAL_CONFIG_REL, LOCAL_CONFIG_REL)
    enabled = set(local_cfg.get("enabledLanes") or [])
    lanes_to_check = [lane for lane in SUPPORTED_LANES if lane in enabled]
    if len(lanes_to_check) != len(SUPPORTED_LANES):
        missing = sorted(set(SUPPORTED_LANES) - set(lanes_to_check))
        raise ReleaseError("MISSING_ENABLED_LANES", f"missing required lane(s) in .podcast-local.json: {', '.join(missing)}")

    rt_real = runtime_root.resolve()
    host_cfg = _load_host_config(runtime_root)
    node_bin = _resolve_node_bin(runtime_root, host_cfg, node_bin_arg)
    python_bin = _resolve_python_bin(host_cfg, python_bin_arg)
    lane_script = rt_real / "podcast/tools/run-temporary-vm-lane.mjs"
    env = {
        "PATH": f"{Path(node_bin).parent}:{Path(python_bin).parent}:/usr/bin:/bin",
        "TZ": "Asia/Taipei",
        "PYTHONDONTWRITEBYTECODE": "1",
        "PODCAST_VM_MANIFEST_SHA256": manifest_sha,
        "PODCAST_VM_CONFIG_SHA256": config_sha,
    }

    deadline = time.monotonic() + float(timeout_sec)
    verified_lanes: list[str] = []
    for lane in lanes_to_check:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise ReleaseError("HEALTHCHECK_BUDGET_EXCEEDED", f"healthcheck budget ({timeout_sec}s) exhausted before lane={lane}")
        step_timeout = min(8.0, remaining)
        try:
            proc = subprocess.run(
                [node_bin, str(lane_script), "--mode", "production-vm", "--verify-only", lane],
                cwd=str(rt_real / "podcast"),
                env=env,
                capture_output=True,
                text=True,
                timeout=step_timeout,
                check=False,
            )
        except subprocess.TimeoutExpired:
            raise ReleaseError("LANE_VERIFY_TIMEOUT", f"lane={lane} timed out after {step_timeout:.1f}s") from None
        if proc.returncode != 0:
            raise ReleaseError("LANE_VERIFY_FAILED", f"lane={lane} rc={proc.returncode}: {proc.stderr.strip()[:240]}")
        try:
            payload = json.loads(proc.stdout)
        except ValueError:
            raise ReleaseError("LANE_VERIFY_INVALID_JSON", f"lane={lane} stdout not JSON") from None
        if payload.get("ok") is not True:
            raise ReleaseError("LANE_VERIFY_NOT_OK", f"lane={lane} returned ok={payload.get('ok')!r}")
        verified_lanes.append(lane)

    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise ReleaseError("HEALTHCHECK_BUDGET_EXCEEDED", f"healthcheck budget ({timeout_sec}s) exhausted before drive-receive")
    dr_timeout = min(10.0, remaining)
    drive_tick_script = rt_real / "podcast/tools/run-drive-receive-tick.py"
    drive_contract = rt_real / DRIVE_CONTRACT_REL
    try:
        dr_proc = subprocess.run(
            [python_bin, "-I", "-B", str(drive_tick_script), "--runtime-contract", str(drive_contract), "--verify-only"],
            cwd=str(rt_real / "podcast"),
            env=env,
            capture_output=True,
            text=True,
            timeout=dr_timeout,
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise ReleaseError("DRIVE_RECEIVE_VERIFY_TIMEOUT", f"run-drive-receive-tick.py --verify-only timed out after {dr_timeout:.1f}s") from None
    if dr_proc.returncode != 0:
        raise ReleaseError(
            "DRIVE_RECEIVE_VERIFY_FAILED",
            f"rc={dr_proc.returncode} stdout={dr_proc.stdout.strip()[:200]} stderr={dr_proc.stderr.strip()[:200]}",
        )
    try:
        dr_payload = json.loads(dr_proc.stdout)
    except ValueError:
        raise ReleaseError("DRIVE_RECEIVE_VERIFY_INVALID_JSON", "drive-receive --verify-only stdout not JSON") from None
    if dr_payload.get("status") != "VERIFIED_ONLY":
        raise ReleaseError("DRIVE_RECEIVE_VERIFY_NOT_OK", f"unexpected status={dr_payload.get('status')!r}")

    return {
        "ok": True,
        "phase": "healthcheck",
        "sha": expected_sha,
        "active_dir": str(active_dir),
        "verified_lanes": verified_lanes,
        "drive_receive": dr_payload.get("status"),
        "timeout_budget_sec": float(timeout_sec),
    }


def cmd_bootstrap_baseline(
    source_dir: Path,
    runtime_root: Path,
    sha: str,
    *,
    pin_file_arg: str | None = None,
    maintenance_marker_arg: str | None = None,
    node_bin_arg: str | None = None,
    python_bin_arg: str | None = None,
    repo: str = "qw2811569/jcv-podcast",
    branch: str = "release/p3-drive-flow-v3",
    component: str = "podcast-runtime",
    allow_existing_link: bool = False,
    sync_live: bool = False,
) -> dict:
    """First-time enablement: register live root (or `--sync-live` in clean test roots) as release 1 + `current`."""
    link_path = runtime_root / "current"
    if (link_path.exists() or link_path.is_symlink()) and not allow_existing_link:
        raise ReleaseError("ALREADY_MIGRATED", f"{link_path} already exists; refusing overwrite without --allow-existing-link")

    preflight_res = cmd_preflight(
        source_dir,
        runtime_root,
        pin_file_arg=pin_file_arg,
        maintenance_marker_arg=maintenance_marker_arg,
        require_migrated=False,
        allow_maintenance_marker=True,
    )
    release_dir = runtime_root / "releases" / sha
    prepare_res = cmd_prepare(
        source_dir,
        runtime_root,
        release_dir,
        sha,
        repo=repo,
        branch=branch,
        component=component,
    )

    pin_file = _resolve_pin_file(runtime_root, pin_file_arg)
    host_cfg = _load_host_config(runtime_root)
    lock_fds = _wait_lanes_and_acquire_locks(
        runtime_root,
        host_cfg,
        wait_sec=_default_lock_wait_sec(runtime_root, host_cfg, None),
    )
    try:
        if sync_live:
            _, target_map = _load_vm_manifest(release_dir, check_hashes=True)
            for rel in sorted(target_map):
                src_f = release_dir / rel
                dst_f = runtime_root / rel
                _assert_no_symlink_ancestors(dst_f, runtime_root)
                if dst_f.is_symlink():
                    raise ReleaseError("UNSAFE_SYMLINK", f"live destination is a symlink: {rel}")
                mode = 0o755 if (os.stat(str(src_f)).st_mode & 0o111) else 0o644
                _atomic_write_bytes(dst_f, src_f.read_bytes(), mode)
            if (release_dir / EXTERNAL_INPUTS_REL).is_file():
                _atomic_write_bytes(
                    runtime_root / EXTERNAL_INPUTS_REL,
                    (release_dir / EXTERNAL_INPUTS_REL).read_bytes(),
                    0o644,
                )
            manifest_bytes = (release_dir / VM_MANIFEST_REL).read_bytes()
            _atomic_write_bytes(runtime_root / VM_MANIFEST_REL, manifest_bytes, 0o644)
            if pin_file is not None:
                manifest_sha = hashlib.sha256(manifest_bytes).hexdigest()
                pin_bytes, pin_mode, _ = _prepare_manifest_pin_update(pin_file, manifest_sha)
                _atomic_write_bytes(pin_file, pin_bytes, pin_mode)

        _verify_live_parity(runtime_root, release_dir, pin_file)
        _atomic_symlink(release_dir, link_path)
    finally:
        _release_runtime_locks(lock_fds)

    health_res = cmd_healthcheck(
        runtime_root,
        sha,
        link_path,
        pin_file_arg=pin_file_arg,
        maintenance_marker_arg=maintenance_marker_arg,
        node_bin_arg=node_bin_arg,
        python_bin_arg=python_bin_arg,
        allow_maintenance_marker=True,
    )
    return {
        "ok": True,
        "phase": "bootstrap-baseline",
        "sha": sha,
        "sync_live": sync_live,
        "preflight": preflight_res,
        "prepare": prepare_res,
        "healthcheck": health_res,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Option 1 immutable release manager for jcv-podcast")
    sub = parser.add_subparsers(dest="command", required=True)

    p_pre = sub.add_parser("preflight", help="Validate source tree, runtime root, and detect live drift")
    p_pre.add_argument("--source-dir", required=True)
    p_pre.add_argument("--runtime-root", required=True)
    p_pre.add_argument("--prev-sha", default="")
    p_pre.add_argument("--pin-file")
    p_pre.add_argument("--maintenance-marker")

    p_prep = sub.add_parser("prepare", help="Create immutable release directory with SHA256SUMS")
    p_prep.add_argument("--source-dir", required=True)
    p_prep.add_argument("--runtime-root", required=True)
    p_prep.add_argument("--release-dir", required=True)
    p_prep.add_argument("--sha", required=True)
    p_prep.add_argument("--repo", default="qw2811569/jcv-podcast")
    p_prep.add_argument("--branch", default="release/p3-drive-flow-v3")
    p_prep.add_argument("--component", default="podcast-runtime")

    p_act = sub.add_parser("activate", help="Guarded Option 1 switch with marker, locks, backups, and journal")
    p_act.add_argument("--runtime-root", required=True)
    p_act.add_argument("--target", required=True)
    p_act.add_argument("--link", required=True)
    p_act.add_argument("--prev-sha", default="")
    p_act.add_argument("--pin-file")
    p_act.add_argument("--maintenance-marker")
    p_act.add_argument("--lock-wait-sec", type=float)

    p_rb = sub.add_parser("rollback", help="Restore previous release via journal+backups or prev_release_dir")
    p_rb.add_argument("--runtime-root", required=True)
    p_rb.add_argument("--target", required=True)
    p_rb.add_argument("--link", required=True)
    p_rb.add_argument("--pin-file")
    p_rb.add_argument("--maintenance-marker")
    p_rb.add_argument("--lock-wait-sec", type=float)

    p_hc = sub.add_parser("healthcheck", help="Verify active release, live parity, pins, and all 5 lanes + drive-receive")
    p_hc.add_argument("--runtime-root", required=True)
    p_hc.add_argument("--expected-sha", required=True)
    p_hc.add_argument("--link", required=True)
    p_hc.add_argument("--pin-file")
    p_hc.add_argument("--maintenance-marker")
    p_hc.add_argument("--node-bin")
    p_hc.add_argument("--python-bin")
    p_hc.add_argument("--timeout-sec", type=float, default=DEFAULT_HEALTHCHECK_TIMEOUT_SEC)
    p_hc.add_argument("--allow-maintenance-marker", action="store_true")

    p_boot = sub.add_parser("bootstrap-baseline", help="Register existing live root as first completed release")
    p_boot.add_argument("--source-dir", required=True)
    p_boot.add_argument("--runtime-root", required=True)
    p_boot.add_argument("--sha", required=True)
    p_boot.add_argument("--pin-file")
    p_boot.add_argument("--maintenance-marker")
    p_boot.add_argument("--node-bin")
    p_boot.add_argument("--python-bin")
    p_boot.add_argument("--repo", default="qw2811569/jcv-podcast")
    p_boot.add_argument("--branch", default="release/p3-drive-flow-v3")
    p_boot.add_argument("--component", default="podcast-runtime")
    p_boot.add_argument("--allow-existing-link", action="store_true")
    p_boot.add_argument("--sync-live", action="store_true")

    p_ver = sub.add_parser("verify", help="Verify an existing release directory")
    p_ver.add_argument("--release-dir", required=True)

    args = parser.parse_args(argv)
    try:
        if args.command == "preflight":
            out = cmd_preflight(
                Path(args.source_dir),
                Path(args.runtime_root),
                prev_sha=args.prev_sha,
                pin_file_arg=args.pin_file,
                maintenance_marker_arg=args.maintenance_marker,
            )
        elif args.command == "prepare":
            out = cmd_prepare(
                Path(args.source_dir),
                Path(args.runtime_root),
                Path(args.release_dir),
                args.sha,
                repo=args.repo,
                branch=args.branch,
                component=args.component,
            )
        elif args.command == "activate":
            out = cmd_activate(
                Path(args.runtime_root),
                Path(args.target),
                Path(args.link),
                prev_sha=args.prev_sha,
                pin_file_arg=args.pin_file,
                maintenance_marker_arg=args.maintenance_marker,
                lock_wait_sec=args.lock_wait_sec,
            )
        elif args.command == "rollback":
            out = cmd_rollback(
                Path(args.runtime_root),
                Path(args.target),
                Path(args.link),
                pin_file_arg=args.pin_file,
                maintenance_marker_arg=args.maintenance_marker,
                lock_wait_sec=args.lock_wait_sec,
            )
        elif args.command == "healthcheck":
            out = cmd_healthcheck(
                Path(args.runtime_root),
                args.expected_sha,
                Path(args.link),
                pin_file_arg=args.pin_file,
                maintenance_marker_arg=args.maintenance_marker,
                node_bin_arg=args.node_bin,
                python_bin_arg=args.python_bin,
                timeout_sec=args.timeout_sec,
                allow_maintenance_marker=args.allow_maintenance_marker,
            )
        elif args.command == "bootstrap-baseline":
            out = cmd_bootstrap_baseline(
                Path(args.source_dir),
                Path(args.runtime_root),
                args.sha,
                pin_file_arg=args.pin_file,
                maintenance_marker_arg=args.maintenance_marker,
                node_bin_arg=args.node_bin,
                python_bin_arg=args.python_bin,
                repo=args.repo,
                branch=args.branch,
                component=args.component,
                allow_existing_link=args.allow_existing_link,
                sync_live=args.sync_live,
            )
        else:
            ok, err, verified = verify_release_dir(Path(args.release_dir))
            if not ok:
                raise ReleaseError("VERIFY_FAILED", err)
            out = {"ok": True, "phase": "verify", "release_dir": args.release_dir, "verified_files": len(verified)}
    except ReleaseError as exc:
        print(
            json.dumps({"ok": False, "command": args.command, "code": exc.code, "error": exc.detail}, ensure_ascii=False),
            file=sys.stderr,
        )
        return 1

    print(json.dumps(out, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
