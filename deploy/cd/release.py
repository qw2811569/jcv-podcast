#!/usr/bin/env python3
"""Immutable release lifecycle manager for jcv-podcast mac-mini pull CD (CD-4).

Compatible with `/usr/bin/python3 -I -B` (Python 3.9+ standard library only).
Manages:
  - preflight:          verify source closure/syntax, runtime root, and detect live drift
  - prepare:            materialize immutable releases/<sha> with shared data symlinks & pins
  - sync-mutable:       reconcile renameSync-detached mutable files & new epNN dirs to shared root
  - activate:           verify release, reconcile prior mutable files, switch current + pins atomically
  - healthcheck:        verify current symlink, SHA256SUMS, manifests, pins, and lane --verify-only
  - rollback:           one-step atomic revert of current symlink + pins to prev_release_dir
  - bootstrap-baseline: one-time migration from flat runtime root into releases/<sha> + current
  - verify:             read-only integrity check of an existing release directory
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys

SHA40_RE = re.compile(r"^[0-9a-f]{40}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
EP_DIR_RE = re.compile(r"^ep[1-9][0-9]*$")
PIN_LINE_RE = re.compile(r"^((?:export\s+)?(PODCAST_VM_MANIFEST_SHA256|PODCAST_VM_CONFIG_SHA256)=)([^\r\n]*)$", re.M)

SUPPORTED_LANES = (
    "postclose",
    "release",
    "mainline-deadline",
    "biaotai-preview",
    "recording-preflight",
)

SHARED_MUTABLE_DIRS = (
    ".tmp",
    "podcast/.tmp",
    "podcast/.cache",
    "podcast/data/author-jobs",
    "podcast/data/biaotai-review",
    "podcast/data/card-jobs",
    "podcast/data/challenger-models",
    "podcast/data/cowork",
    "podcast/data/cowork-daily",
    "podcast/data/delivery-jobs",
    "podcast/data/drive-candidates",
    "podcast/data/drive-discovery",
    "podcast/data/drive-received",
    "podcast/data/ep64-card-rescue",
    "podcast/data/ep64-reviewed-repair",
    "podcast/data/industry-map",
    "podcast/data/mainline-jobs",
    "podcast/data/notion-sync-canonical",
    "podcast/data/notion-transcript-sync",
    "podcast/data/production-notify",
    "podcast/data/raw",
    "podcast/data/recording-preflight",
    "podcast/data/research-mainline-calendar",
    "podcast/data/shared-research",
    "podcast/data/transcript-proofread",
    "podcast/data/vm-runtime",
    "podcast/data/voice-lexicon-candidates",
)

OPTIONAL_SHARED_HOST_DIRS = (
    "node_modules",
    ".venv",
)

FIXED_MUTABLE_FILES = (
    "podcast/data/drive-receive.lock",
    "podcast/data/notion-sync-state.json",
)

RELEASE_WRAPPER_FILES = (
    ("deploy/cd/release.py", 0o755),
    ("deploy/cd/jcv-podcast-lane.sh", 0o755),
    ("deploy/runtime-external-inputs.json", 0o644),
)

HOST_CONFIG_FILENAME = ".cd-host-config.json"
RELEASE_PIN_FILENAME = ".cd-release-pin.env"
RELEASE_MANIFEST_FILENAME = ".jcv-release-manifest.json"
VM_MANIFEST_REL = "deploy/vm-runtime-manifest.json"
EXTERNAL_INPUTS_REL = "deploy/runtime-external-inputs.json"
DRIVE_CONTRACT_REL = "deploy/drive-candidate-runtime.production.json"
LOCAL_CONFIG_REL = ".podcast-local.json"


class ReleaseError(RuntimeError):
    """Error raised during jcv-podcast CD lifecycle operations."""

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


def _load_host_config(shared_root: Path) -> dict:
    cfg_path = shared_root / HOST_CONFIG_FILENAME
    if not cfg_path.exists() and not cfg_path.is_symlink():
        return {}
    return _load_json_regular(cfg_path, HOST_CONFIG_FILENAME)


def _resolve_pin_file(shared_root: Path, pin_file_arg: str | None) -> Path | None:
    if pin_file_arg:
        return Path(os.path.expanduser(pin_file_arg))
    cfg = _load_host_config(shared_root)
    raw = cfg.get("pin_file")
    if isinstance(raw, str) and raw.strip():
        return Path(os.path.expanduser(raw.strip()))
    return None


def _load_external_inputs(root: Path) -> set[str]:
    policy_path = root / EXTERNAL_INPUTS_REL
    if not policy_path.exists():
        return set(FIXED_MUTABLE_FILES)
    policy = _load_json_regular(policy_path, EXTERNAL_INPUTS_REL)
    paths = policy.get("paths", [])
    if not isinstance(paths, list):
        raise ReleaseError("INVALID_EXTERNAL_INPUTS", "paths must be an array")
    result = set(FIXED_MUTABLE_FILES)
    for rel in paths:
        _validate_rel_path(rel, EXTERNAL_INPUTS_REL)
        result.add(rel)
    return result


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


def _validate_python_syntax(path: Path, label: str) -> None:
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


def _read_pin_values(pin_path: Path, label: str) -> dict[str, str]:
    _assert_regular_file(pin_path, label)
    try:
        text = pin_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ReleaseError("PIN_READ_FAILED", f"cannot read {label}: {type(exc).__name__}") from None
    found: dict[str, str] = {}
    for line in text.splitlines():
        m = PIN_LINE_RE.match(line.strip())
        if not m:
            continue
        key = m.group(2)
        val = m.group(3).strip().strip('"').strip("'")
        found[key] = val
    for req in ("PODCAST_VM_MANIFEST_SHA256", "PODCAST_VM_CONFIG_SHA256"):
        if not SHA256_RE.fullmatch(found.get(req, "")):
            raise ReleaseError("PIN_KEY_MISSING_OR_INVALID", f"{req} missing or invalid in {label}")
    return found


def _prepare_external_pin_update(pin_path: Path, manifest_sha: str, config_sha: str) -> tuple[bytes, int]:
    _assert_regular_file(pin_path, "external pin file")
    mode = os.stat(str(pin_path)).st_mode & 0o777
    try:
        text = pin_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ReleaseError("PIN_READ_FAILED", f"cannot read external pin file: {type(exc).__name__}") from None

    replacements = {
        "PODCAST_VM_MANIFEST_SHA256": manifest_sha,
        "PODCAST_VM_CONFIG_SHA256": config_sha,
    }
    seen: set[str] = set()
    lines = text.splitlines(keepends=True)
    new_lines: list[str] = []
    for raw_line in lines:
        stripped = raw_line.rstrip("\r\n")
        ending = raw_line[len(stripped):] or "\n"
        m = PIN_LINE_RE.match(stripped.strip())
        if m:
            key = m.group(2)
            if key in seen:
                raise ReleaseError("PIN_DUPLICATE_KEY", f"duplicate {key} in external pin file")
            seen.add(key)
            indent = stripped[: len(stripped) - len(stripped.lstrip())]
            new_lines.append(f"{indent}{m.group(1)}{replacements[key]}{ending}")
        else:
            new_lines.append(raw_line)

    missing = sorted(set(replacements) - seen)
    if missing:
        raise ReleaseError("PIN_KEY_MISSING", f"external pin file missing key(s): {', '.join(missing)}")

    return "".join(new_lines).encode("utf-8"), mode


def _discover_shared_mutable_files(shared_root: Path, manifest_paths: set[str], external_inputs: set[str]) -> list[str]:
    files: set[str] = set(external_inputs)
    for rel_dir in ("podcast/data", "podcast/data/strategy-evaluation"):
        d = shared_root / rel_dir
        if d.is_dir() and not d.is_symlink():
            for child in sorted(d.iterdir()):
                rel = f"{rel_dir}/{child.name}"
                if rel in manifest_paths or rel in SHARED_MUTABLE_DIRS:
                    continue
                if child.is_file() and not child.is_symlink():
                    files.add(rel)
    return sorted(p for p in files if p not in manifest_paths)


def _discover_shared_ep_dirs(shared_root: Path) -> list[str]:
    podcast_dir = shared_root / "podcast"
    if not podcast_dir.is_dir() or podcast_dir.is_symlink():
        return []
    eps: list[str] = []
    for entry in sorted(podcast_dir.iterdir()):
        if entry.is_dir() and not entry.is_symlink() and EP_DIR_RE.fullmatch(entry.name):
            eps.append(f"podcast/{entry.name}")
    return eps


def _is_allowlisted_live_mutable_rel(
    rel: str,
    *,
    manifest_paths: set[str],
    external_inputs: set[str],
) -> bool:
    if rel in manifest_paths:
        return False
    if rel in external_inputs:
        return True
    parts = rel.split("/")
    if len(parts) >= 2 and parts[0] == "podcast" and EP_DIR_RE.fullmatch(parts[1]):
        return True
    if rel.startswith("podcast/data/") and not rel.startswith("podcast/data/scanner-sources/"):
        return not rel.endswith((".py", ".mjs", ".js", ".cjs", ".sh"))
    return False


def verify_release_dir(
    release_dir: Path,
    *,
    shared_root: Path | None = None,
    allow_live_mutable: bool = False,
) -> tuple[bool, str, list[str]]:
    """Verify SHA256SUMS, immutable files, and shared symlink boundaries inside `release_dir`."""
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
    except ReleaseError as exc:
        return False, exc.detail, []

    manifest_paths = set(manifest_map)
    external_inputs = _load_external_inputs(release_dir)
    shared_real = shared_root.resolve() if shared_root is not None else None

    actual_regular: set[str] = set()
    for root_str, dirs, filenames in os.walk(str(release_dir), followlinks=False):
        root_p = Path(root_str)
        if ".git" in dirs:
            return False, f".git directory forbidden inside release: {release_dir}", []
        kept_dirs: list[str] = []
        for dname in dirs:
            dpath = root_p / dname
            rel_d = dpath.relative_to(release_dir).as_posix()
            if dpath.is_symlink():
                if shared_real is not None:
                    resolved = dpath.resolve()
                    if not resolved.is_relative_to(shared_real):
                        return False, f"symlink escapes shared_root: {rel_d} -> {resolved}", []
                continue
            kept_dirs.append(dname)
        dirs[:] = kept_dirs

        for fname in filenames:
            if fname == ".git":
                return False, f".git file forbidden inside release: {release_dir}", []
            fpath = root_p / fname
            rel_f = fpath.relative_to(release_dir).as_posix()
            if fpath.is_symlink():
                if shared_real is not None:
                    resolved = fpath.resolve()
                    if not resolved.is_relative_to(shared_real):
                        return False, f"symlink escapes shared_root: {rel_f} -> {resolved}", []
                continue
            if rel_f != "SHA256SUMS":
                actual_regular.add(rel_f)

    unexpected = sorted(actual_regular - set(expected))
    if unexpected:
        if allow_live_mutable:
            disallowed = [
                rel
                for rel in unexpected
                if not _is_allowlisted_live_mutable_rel(
                    rel, manifest_paths=manifest_paths, external_inputs=external_inputs
                )
            ]
            if disallowed:
                return False, f"unexpected drifted file(s): {', '.join(disallowed[:5])}", []
        else:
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


def _verify_release_pins(release_dir: Path, shared_root: Path, pin_file: Path | None) -> dict[str, str]:
    pin_env_path = release_dir / RELEASE_PIN_FILENAME
    pin_vals = _read_pin_values(pin_env_path, RELEASE_PIN_FILENAME)
    manifest_sha = _file_sha256(release_dir / VM_MANIFEST_REL)
    config_sha = _file_sha256(release_dir / LOCAL_CONFIG_REL)
    if pin_vals["PODCAST_VM_MANIFEST_SHA256"] != manifest_sha:
        raise ReleaseError("RELEASE_PIN_MISMATCH", "PODCAST_VM_MANIFEST_SHA256 != release vm-runtime-manifest.json")
    if pin_vals["PODCAST_VM_CONFIG_SHA256"] != config_sha:
        raise ReleaseError("RELEASE_PIN_MISMATCH", "PODCAST_VM_CONFIG_SHA256 != release .podcast-local.json")
    if pin_file is not None and (pin_file.exists() or pin_file.is_symlink()):
        ext_vals = _read_pin_values(pin_file, "external pin file")
        if ext_vals != pin_vals:
            raise ReleaseError("EXTERNAL_PIN_MISMATCH", "external pin file does not match active release pin")
    return pin_vals


def _ensure_release_symlink(link_path: Path, target_path: Path) -> None:
    if link_path.is_symlink():
        if os.readlink(str(link_path)) == str(target_path):
            return
        link_path.unlink()
    elif link_path.exists():
        raise ReleaseError("SYMLINK_COLLISION", f"non-symlink path blocks shared link: {link_path}")
    link_path.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
    os.symlink(str(target_path), str(link_path))


def _sync_mutable_for_release(release_dir: Path, shared_root: Path) -> dict:
    _assert_real_dir(release_dir, "release_dir")
    _assert_real_dir(shared_root, "shared_root")
    if release_dir.resolve() == shared_root.resolve():
        raise ReleaseError("UNSAFE_SYNC_ROOT", "release_dir and shared_root must be distinct")
    _, manifest_map = _load_vm_manifest(release_dir, check_hashes=False)
    manifest_paths = set(manifest_map)
    external_inputs = _load_external_inputs(release_dir)

    reconciled_files: list[str] = []
    reconciled_ep_dirs: list[str] = []

    candidate_files = sorted(external_inputs - manifest_paths)
    for rel_dir in ("podcast/data", "podcast/data/strategy-evaluation"):
        d = release_dir / rel_dir
        if d.is_dir() and not d.is_symlink():
            for child in sorted(d.iterdir()):
                rel = f"{rel_dir}/{child.name}"
                if rel not in manifest_paths and rel not in SHARED_MUTABLE_DIRS and child.is_file() and not child.is_symlink():
                    if rel not in candidate_files:
                        candidate_files.append(rel)

    for rel in candidate_files:
        rel_path = release_dir / rel
        shared_path = shared_root / rel
        if rel_path.is_file() and not rel_path.is_symlink():
            mode = os.stat(str(rel_path)).st_mode & 0o777
            _atomic_write_bytes(shared_path, rel_path.read_bytes(), mode or 0o644)
            tmp_link = rel_path.with_name(f".{rel_path.name}.{os.getpid()}.{secrets.token_hex(4)}.lnk")
            if tmp_link.exists() or tmp_link.is_symlink():
                tmp_link.unlink()
            os.symlink(str(shared_path), str(tmp_link))
            os.replace(str(tmp_link), str(rel_path))
            reconciled_files.append(rel)
        elif (shared_path.exists() or shared_path.is_symlink()) and not rel_path.exists() and not rel_path.is_symlink():
            _ensure_release_symlink(rel_path, shared_path)

    rel_podcast = release_dir / "podcast"
    shared_podcast = shared_root / "podcast"
    if rel_podcast.is_dir() and not rel_podcast.is_symlink():
        for entry in sorted(rel_podcast.iterdir()):
            if entry.is_symlink() or not entry.is_dir() or not EP_DIR_RE.fullmatch(entry.name):
                continue
            shared_ep = shared_podcast / entry.name
            if shared_ep.exists() or shared_ep.is_symlink():
                raise ReleaseError("EP_DIR_COLLISION", f"both release and shared_root have real dir podcast/{entry.name}")
            shared_podcast.mkdir(parents=True, exist_ok=True, mode=0o755)
            shutil.move(str(entry), str(shared_ep))
            os.symlink(str(shared_ep), str(entry))
            reconciled_ep_dirs.append(f"podcast/{entry.name}")

    for ep_rel in _discover_shared_ep_dirs(shared_root):
        _ensure_release_symlink(release_dir / ep_rel, shared_root / ep_rel)

    return {
        "reconciled_files": reconciled_files,
        "reconciled_ep_dirs": reconciled_ep_dirs,
    }


def _populate_shared_links(release_dir: Path, shared_root: Path, *, ensure_dirs: bool) -> list[str]:
    _, manifest_map = _load_vm_manifest(release_dir, check_hashes=False)
    manifest_paths = set(manifest_map)
    external_inputs = _load_external_inputs(release_dir)
    created_links: list[str] = []

    for rel_dir in SHARED_MUTABLE_DIRS:
        if rel_dir in manifest_paths:
            raise ReleaseError("MANIFEST_MUTABLE_OVERLAP", f"shared dir overlaps manifest: {rel_dir}")
        shared_dir = shared_root / rel_dir
        if ensure_dirs and not shared_dir.exists() and not shared_dir.is_symlink():
            shared_dir.mkdir(parents=True, exist_ok=True, mode=0o755)
        if shared_dir.exists() or shared_dir.is_symlink():
            _ensure_release_symlink(release_dir / rel_dir, shared_dir)
            created_links.append(rel_dir)

    for rel_dir in OPTIONAL_SHARED_HOST_DIRS:
        shared_dir = shared_root / rel_dir
        if shared_dir.exists():
            _ensure_release_symlink(release_dir / rel_dir, shared_dir)
            created_links.append(rel_dir)

    for ep_rel in _discover_shared_ep_dirs(shared_root):
        _ensure_release_symlink(release_dir / ep_rel, shared_root / ep_rel)
        created_links.append(ep_rel)

    for rel_file in _discover_shared_mutable_files(shared_root, manifest_paths, external_inputs):
        shared_file = shared_root / rel_file
        if shared_file.is_file() and not shared_file.is_symlink():
            _ensure_release_symlink(release_dir / rel_file, shared_file)
            created_links.append(rel_file)

    return created_links


def cmd_preflight(
    source_dir: Path,
    runtime_root: Path,
    shared_root: Path,
    *,
    prev_sha: str = "",
    pin_file_arg: str | None = None,
    require_migrated: bool = True,
) -> dict:
    if sys.version_info < (3, 9):
        raise ReleaseError("UNSUPPORTED_PYTHON", f"Python 3.9+ required, got {sys.version.split()[0]}")

    _assert_real_dir(source_dir, "source_dir")
    _assert_real_dir(runtime_root, "runtime_root")
    _assert_real_dir(shared_root, "shared_root")

    _, manifest_map = _load_vm_manifest(source_dir, check_hashes=True)
    external_inputs = _load_external_inputs(source_dir)
    overlap = sorted(set(manifest_map) & external_inputs)
    if overlap:
        raise ReleaseError("MANIFEST_POLICY_OVERLAP", f"disjoint boundary violated: {', '.join(overlap[:5])}")

    for rel, _ in RELEASE_WRAPPER_FILES:
        _assert_regular_file(source_dir / rel, f"source {rel}")
    _validate_python_syntax(source_dir / "deploy/cd/release.py", "source deploy/cd/release.py")
    _validate_python_syntax(source_dir / "podcast/tools/run-drive-receive-tick.py", "source run-drive-receive-tick.py")
    _validate_bash_syntax(source_dir / "deploy/cd/jcv-podcast-lane.sh", "source deploy/cd/jcv-podcast-lane.sh")
    _validate_bash_syntax(source_dir / "podcast/tools/post-close-trigger.sh", "source post-close-trigger.sh")
    _validate_bash_syntax(source_dir / "podcast/tools/podcast-release-trigger.sh", "source podcast-release-trigger.sh")

    local_cfg_path = shared_root / LOCAL_CONFIG_REL
    local_cfg = _load_json_regular(local_cfg_path, f"shared {LOCAL_CONFIG_REL}")
    if local_cfg.get("mode") != "production-vm":
        raise ReleaseError("VM_RUNTIME_MODE_MISMATCH", f"expected production-vm, got {local_cfg.get('mode')!r}")

    pin_file = _resolve_pin_file(shared_root, pin_file_arg)

    active_sha: str | None = None
    active_dir: Path | None = None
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
        ok, err, _ = verify_release_dir(active_dir, shared_root=shared_root, allow_live_mutable=True)
        if not ok:
            raise ReleaseError("LIVE_RUNTIME_DRIFT_DETECTED", err)
        _verify_release_pins(active_dir, shared_root, pin_file)

        shared_real = shared_root.resolve()
        for rel_dir in SHARED_MUTABLE_DIRS:
            link = active_dir / rel_dir
            if link.exists() or link.is_symlink():
                if not link.is_symlink() or not link.resolve().is_relative_to(shared_real):
                    raise ReleaseError(
                        "LIVE_RUNTIME_DRIFT_DETECTED",
                        f"shared mutable dir must be symlink into shared_root: {rel_dir}",
                    )

        # Reject colliding epNN real dir in active release vs shared_root
        rel_podcast = active_dir / "podcast"
        shared_podcast = shared_root / "podcast"
        if rel_podcast.is_dir() and shared_podcast.is_dir():
            for entry in rel_podcast.iterdir():
                if not entry.is_symlink() and entry.is_dir() and EP_DIR_RE.fullmatch(entry.name):
                    if (shared_podcast / entry.name).exists():
                        raise ReleaseError("EP_DIR_COLLISION", f"real dir podcast/{entry.name} collides with shared_root")

    return {
        "ok": True,
        "phase": "preflight",
        "python": sys.version.split()[0],
        "source_dir": str(source_dir),
        "runtime_root": str(runtime_root),
        "shared_root": str(shared_root),
        "active_sha": active_sha,
        "manifest_files": len(manifest_map),
    }


def _render_drive_contract(contract_bytes: bytes, release_dir: Path, host_cfg: dict) -> bytes:
    doc = json.loads(contract_bytes.decode("utf-8"))
    override = host_cfg.get("drive_candidate_runtime_override")
    if isinstance(override, dict):
        for key in ("host", "identity", "node_binary", "candidate_root", "received_root", "state_root", "lock_path"):
            if key in override:
                doc[key] = override[key]
    doc["podcast_dir"] = str(release_dir / "podcast")
    return (json.dumps(doc, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def cmd_prepare(
    source_dir: Path,
    runtime_root: Path,
    release_dir: Path,
    sha: str,
    *,
    shared_root: Path,
    repo: str = "qw2811569/jcv-podcast",
    branch: str = "release/p3-drive-flow-v3",
    component: str = "podcast-runtime",
) -> dict:
    if not SHA40_RE.fullmatch(sha):
        raise ReleaseError("INVALID_SHA", f"sha must be 40-char lowercase hex, got {sha!r}")

    _assert_real_dir(source_dir, "source_dir")
    _assert_real_dir(runtime_root, "runtime_root")
    _assert_real_dir(shared_root, "shared_root")

    if release_dir.is_symlink() or release_dir.exists():
        raise ReleaseError("RELEASE_EXISTS", f"immutable release_dir already exists: {release_dir}")

    releases_parent = release_dir.parent
    if releases_parent.is_symlink():
        raise ReleaseError("UNSAFE_SYMLINK", f"releases parent must not be a symlink: {releases_parent}")
    releases_parent.mkdir(parents=True, exist_ok=True, mode=0o755)

    manifest_doc, manifest_map = _load_vm_manifest(source_dir, check_hashes=True)
    host_cfg = _load_host_config(shared_root)
    local_cfg_src = shared_root / LOCAL_CONFIG_REL
    local_cfg = _load_json_regular(local_cfg_src, f"shared {LOCAL_CONFIG_REL}")
    if local_cfg.get("mode") != "production-vm":
        raise ReleaseError("VM_RUNTIME_MODE_MISMATCH", f"expected production-vm, got {local_cfg.get('mode')!r}")

    staging_dir = releases_parent / f".staging-{sha[:12]}-{os.getpid()}-{secrets.token_hex(4)}"
    staging_dir.mkdir(parents=False, exist_ok=False, mode=0o755)
    try:
        # 1. Copy every manifest-pinned file into staging_dir (preserving executable bit)
        for rel in sorted(manifest_map):
            src_f = source_dir / rel
            dst_f = staging_dir / rel
            dst_f.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
            shutil.copyfile(str(src_f), str(dst_f))
            src_mode = os.stat(str(src_f)).st_mode
            os.chmod(str(dst_f), 0o755 if (src_mode & 0o111) else 0o644)

        # 2. Copy CD runner & policy files
        for rel, mode in RELEASE_WRAPPER_FILES:
            src_f = source_dir / rel
            _assert_regular_file(src_f, f"source {rel}")
            dst_f = staging_dir / rel
            dst_f.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
            shutil.copyfile(str(src_f), str(dst_f))
            os.chmod(str(dst_f), mode)

        # 3. Copy host-local .podcast-local.json as a regular file (never symlink)
        local_cfg_dst = staging_dir / LOCAL_CONFIG_REL
        local_bytes = local_cfg_src.read_bytes()
        _atomic_write_bytes(local_cfg_dst, local_bytes, 0o600)

        # 4. Render drive-candidate-runtime.production.json for the final release_dir path
        contract_dst = staging_dir / DRIVE_CONTRACT_REL
        if contract_dst.exists():
            rendered_contract = _render_drive_contract(contract_dst.read_bytes(), release_dir, host_cfg)
            _atomic_write_bytes(contract_dst, rendered_contract, 0o644)

        # 5. Regenerate deploy/vm-runtime-manifest.json matching the staged regular files
        new_rows = []
        for row in manifest_doc["files"]:
            rel = row["path"]
            new_rows.append({"path": rel, "sha256": _file_sha256(staging_dir / rel)})
        new_manifest = dict(manifest_doc)
        new_manifest["files"] = new_rows
        manifest_bytes = (json.dumps(new_manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        _atomic_write_bytes(staging_dir / VM_MANIFEST_REL, manifest_bytes, 0o644)

        # 6. Write .cd-release-pin.env (0600) matching this release's exact manifest & local config
        manifest_sha = hashlib.sha256(manifest_bytes).hexdigest()
        config_sha = hashlib.sha256(local_bytes).hexdigest()
        pin_content = (
            "# Generated by deploy/cd/release.py prepare; do not hand-edit.\n"
            f"PODCAST_VM_MANIFEST_SHA256={manifest_sha}\n"
            f"PODCAST_VM_CONFIG_SHA256={config_sha}\n"
        ).encode("utf-8")
        _atomic_write_bytes(staging_dir / RELEASE_PIN_FILENAME, pin_content, 0o600)

        # 7. Populate symlinks to shared mutable data directories & files
        links_created = _populate_shared_links(staging_dir, shared_root, ensure_dirs=True)

        # 8. Write .jcv-release-manifest.json & SHA256SUMS (all regular non-symlink files)
        rel_manifest_doc = {
            "schema": "jcv.release-manifest/v1",
            "repo": repo,
            "release_branch": branch,
            "component": component,
            "sha": sha,
            "vm_runtime_manifest_sha256": manifest_sha,
            "vm_config_sha256": config_sha,
        }
        _atomic_write_bytes(
            staging_dir / RELEASE_MANIFEST_FILENAME,
            (json.dumps(rel_manifest_doc, ensure_ascii=False, indent=2) + "\n").encode("utf-8"),
            0o644,
        )

        regular_files: list[Path] = []
        for r, dirs, fnames in os.walk(str(staging_dir), followlinks=False):
            rp = Path(r)
            dirs[:] = sorted(d for d in dirs if not (rp / d).is_symlink())
            for fn in sorted(fnames):
                fp = rp / fn
                if fp.is_symlink():
                    continue
                if fp.relative_to(staging_dir).as_posix() == "SHA256SUMS":
                    continue
                regular_files.append(fp)
        regular_files.sort()

        sum_lines = [f"{_file_sha256(fp)}  {fp.relative_to(staging_dir).as_posix()}" for fp in regular_files]
        _atomic_write_bytes(staging_dir / "SHA256SUMS", ("\n".join(sum_lines) + "\n").encode("utf-8"), 0o644)

        ok, err, _ = verify_release_dir(staging_dir, shared_root=shared_root, allow_live_mutable=False)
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
        "shared_links": len(links_created),
        "regular_files": len(regular_files),
    }


def _activate_common(
    runtime_root: Path,
    target_dir: Path,
    link_path: Path,
    *,
    shared_root: Path,
    pin_file_arg: str | None = None,
    phase: str = "activate",
) -> dict:
    _assert_real_dir(runtime_root, "runtime_root")
    _assert_real_dir(shared_root, "shared_root")
    _assert_real_dir(target_dir, "target release_dir")

    allow_live = phase == "rollback"
    ok, err, verified = verify_release_dir(target_dir, shared_root=shared_root, allow_live_mutable=allow_live)
    if not ok:
        raise ReleaseError("TARGET_VERIFY_FAILED", f"cannot {phase} unverified release {target_dir}: {err}")

    if phase == "rollback":
        _sync_mutable_for_release(target_dir, shared_root)

    rel_manifest = _load_json_regular(target_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
    target_sha = rel_manifest.get("sha")
    if not isinstance(target_sha, str) or not SHA40_RE.fullmatch(target_sha) or target_dir.name != target_sha:
        raise ReleaseError("INVALID_RELEASE_MANIFEST", f"release sha mismatch for {target_dir}")

    pin_vals = _read_pin_values(target_dir / RELEASE_PIN_FILENAME, RELEASE_PIN_FILENAME)
    if pin_vals["PODCAST_VM_MANIFEST_SHA256"] != _file_sha256(target_dir / VM_MANIFEST_REL):
        raise ReleaseError("RELEASE_PIN_MISMATCH", "target manifest pin mismatch")
    if pin_vals["PODCAST_VM_CONFIG_SHA256"] != _file_sha256(target_dir / LOCAL_CONFIG_REL):
        raise ReleaseError("RELEASE_PIN_MISMATCH", "target config pin mismatch")

    pin_file = _resolve_pin_file(shared_root, pin_file_arg)
    prepared_pin: tuple[bytes, int] | None = None
    if pin_file is not None:
        prepared_pin = _prepare_external_pin_update(
            pin_file,
            pin_vals["PODCAST_VM_MANIFEST_SHA256"],
            pin_vals["PODCAST_VM_CONFIG_SHA256"],
        )

    reconcile_summary = {"reconciled_files": [], "reconciled_ep_dirs": []}
    if link_path.is_symlink():
        prev_real = Path(os.path.realpath(link_path))
        if prev_real.is_dir() and prev_real != target_dir.resolve():
            reconcile_summary = _sync_mutable_for_release(prev_real, shared_root)
            _populate_shared_links(target_dir, shared_root, ensure_dirs=False)

    _atomic_symlink(target_dir, link_path)

    pin_updated = False
    if pin_file is not None and prepared_pin is not None:
        _atomic_write_bytes(pin_file, prepared_pin[0], prepared_pin[1])
        pin_updated = True

    return {
        "ok": True,
        "phase": phase,
        "sha": target_sha,
        "link": str(link_path),
        "target": str(target_dir),
        "verified_files": len(verified),
        "pin_updated": pin_updated,
        **reconcile_summary,
    }


def _resolve_node_bin(release_dir: Path, host_cfg: dict, node_bin_arg: str | None) -> str:
    candidates: list[str] = []
    if node_bin_arg:
        candidates.append(node_bin_arg)
    if isinstance(host_cfg.get("node_binary"), str) and host_cfg["node_binary"]:
        candidates.append(host_cfg["node_binary"])
    contract_path = release_dir / DRIVE_CONTRACT_REL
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


def cmd_healthcheck(
    runtime_root: Path,
    expected_sha: str,
    link_path: Path,
    *,
    shared_root: Path,
    pin_file_arg: str | None = None,
    node_bin_arg: str | None = None,
) -> dict:
    if not SHA40_RE.fullmatch(expected_sha):
        raise ReleaseError("INVALID_SHA", f"expected_sha must be 40-char hex, got {expected_sha!r}")

    _assert_real_dir(runtime_root, "runtime_root")
    _assert_real_dir(shared_root, "shared_root")

    active_sha, active_dir = _active_release_from_link(link_path, runtime_root)
    if active_sha != expected_sha:
        raise ReleaseError("ACTIVE_SHA_MISMATCH", f"current points to {active_sha}, expected {expected_sha}")

    rel_manifest = _load_json_regular(active_dir / RELEASE_MANIFEST_FILENAME, RELEASE_MANIFEST_FILENAME)
    if rel_manifest.get("sha") != expected_sha:
        raise ReleaseError("RELEASE_MANIFEST_SHA_MISMATCH", f"{RELEASE_MANIFEST_FILENAME} sha mismatch")

    ok, err, _ = verify_release_dir(active_dir, shared_root=shared_root, allow_live_mutable=True)
    if not ok:
        raise ReleaseError("HEALTHCHECK_VERIFY_FAILED", err)

    pin_file = _resolve_pin_file(shared_root, pin_file_arg)
    pin_vals = _verify_release_pins(active_dir, shared_root, pin_file)

    shared_real = shared_root.resolve()
    for rel_dir in SHARED_MUTABLE_DIRS:
        link = active_dir / rel_dir
        if not link.is_symlink():
            raise ReleaseError("MISSING_SHARED_SYMLINK", f"expected symlink at {rel_dir}")
        if not link.resolve().is_relative_to(shared_real):
            raise ReleaseError("SHARED_SYMLINK_ESCAPE", f"{rel_dir} resolves outside shared_root")

    _validate_bash_syntax(active_dir / "deploy/cd/jcv-podcast-lane.sh", "active jcv-podcast-lane.sh")
    _validate_bash_syntax(active_dir / "podcast/tools/post-close-trigger.sh", "active post-close-trigger.sh")
    _validate_bash_syntax(active_dir / "podcast/tools/podcast-release-trigger.sh", "active podcast-release-trigger.sh")
    _validate_python_syntax(active_dir / "podcast/tools/run-drive-receive-tick.py", "active run-drive-receive-tick.py")

    local_cfg = _load_json_regular(active_dir / LOCAL_CONFIG_REL, LOCAL_CONFIG_REL)
    enabled = set(local_cfg.get("enabledLanes") or [])
    lanes_to_check = [lane for lane in SUPPORTED_LANES if lane in enabled]
    if not lanes_to_check:
        raise ReleaseError("NO_ENABLED_LANES", "no supported production lanes enabled in .podcast-local.json")

    host_cfg = _load_host_config(shared_root)
    node_bin = _resolve_node_bin(active_dir, host_cfg, node_bin_arg)
    lane_script = active_dir / "podcast/tools/run-temporary-vm-lane.mjs"
    env = {
        "PATH": f"{Path(node_bin).parent}:/usr/bin:/bin",
        "TZ": "Asia/Taipei",
        "PYTHONDONTWRITEBYTECODE": "1",
        "PODCAST_VM_MANIFEST_SHA256": pin_vals["PODCAST_VM_MANIFEST_SHA256"],
        "PODCAST_VM_CONFIG_SHA256": pin_vals["PODCAST_VM_CONFIG_SHA256"],
    }

    verified_lanes: list[str] = []
    for lane in lanes_to_check:
        proc = subprocess.run(
            [node_bin, str(lane_script), "--mode", "production-vm", "--verify-only", lane],
            cwd=str(active_dir / "podcast"),
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if proc.returncode != 0:
            raise ReleaseError("LANE_VERIFY_FAILED", f"lane={lane} rc={proc.returncode}: {proc.stderr.strip()[:240]}")
        try:
            payload = json.loads(proc.stdout)
        except ValueError:
            raise ReleaseError("LANE_VERIFY_INVALID_JSON", f"lane={lane} stdout not JSON") from None
        if payload.get("ok") is not True:
            raise ReleaseError("LANE_VERIFY_NOT_OK", f"lane={lane} returned ok={payload.get('ok')!r}")
        verified_lanes.append(lane)

    return {
        "ok": True,
        "phase": "healthcheck",
        "sha": expected_sha,
        "active_dir": str(active_dir),
        "verified_lanes": verified_lanes,
    }


def cmd_bootstrap_baseline(
    source_dir: Path,
    runtime_root: Path,
    sha: str,
    *,
    shared_root: Path,
    pin_file_arg: str | None = None,
    node_bin_arg: str | None = None,
    repo: str = "qw2811569/jcv-podcast",
    branch: str = "release/p3-drive-flow-v3",
    component: str = "podcast-runtime",
    allow_existing_link: bool = False,
) -> dict:
    link_path = runtime_root / "current"
    if (link_path.exists() or link_path.is_symlink()) and not allow_existing_link:
        raise ReleaseError("ALREADY_MIGRATED", f"{link_path} already exists; refusing overwrite without --allow-existing-link")

    preflight_res = cmd_preflight(
        source_dir,
        runtime_root,
        shared_root,
        pin_file_arg=pin_file_arg,
        require_migrated=False,
    )
    release_dir = runtime_root / "releases" / sha
    prepare_res = cmd_prepare(
        source_dir,
        runtime_root,
        release_dir,
        sha,
        shared_root=shared_root,
        repo=repo,
        branch=branch,
        component=component,
    )
    activate_res = _activate_common(
        runtime_root,
        release_dir,
        link_path,
        shared_root=shared_root,
        pin_file_arg=pin_file_arg,
        phase="activate",
    )
    health_res = cmd_healthcheck(
        runtime_root,
        sha,
        link_path,
        shared_root=shared_root,
        pin_file_arg=pin_file_arg,
        node_bin_arg=node_bin_arg,
    )
    return {
        "ok": True,
        "phase": "bootstrap-baseline",
        "sha": sha,
        "preflight": preflight_res,
        "prepare": prepare_res,
        "activate": activate_res,
        "healthcheck": health_res,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Immutable release manager for jcv-podcast")
    sub = parser.add_subparsers(dest="command", required=True)

    p_pre = sub.add_parser("preflight", help="Validate source tree, runtime root, and detect live drift")
    p_pre.add_argument("--source-dir", required=True)
    p_pre.add_argument("--runtime-root", required=True)
    p_pre.add_argument("--shared-root")
    p_pre.add_argument("--prev-sha", default="")
    p_pre.add_argument("--pin-file")

    p_prep = sub.add_parser("prepare", help="Create immutable release directory with SHA256SUMS and pins")
    p_prep.add_argument("--source-dir", required=True)
    p_prep.add_argument("--runtime-root", required=True)
    p_prep.add_argument("--release-dir", required=True)
    p_prep.add_argument("--sha", required=True)
    p_prep.add_argument("--shared-root")
    p_prep.add_argument("--repo", default="qw2811569/jcv-podcast")
    p_prep.add_argument("--branch", default="release/p3-drive-flow-v3")
    p_prep.add_argument("--component", default="podcast-runtime")

    p_sync = sub.add_parser("sync-mutable", help="Reconcile detached mutable files & new epNN dirs to shared root")
    p_sync.add_argument("--release-dir", required=True)
    p_sync.add_argument("--shared-root", required=True)

    for cmd_name in ("activate", "rollback"):
        p_sw = sub.add_parser(cmd_name, help=f"{cmd_name.capitalize()} release and sync pins atomically")
        p_sw.add_argument("--runtime-root", required=True)
        p_sw.add_argument("--target", required=True)
        p_sw.add_argument("--link", required=True)
        p_sw.add_argument("--shared-root")
        p_sw.add_argument("--pin-file")

    p_hc = sub.add_parser("healthcheck", help="Verify active release, pins, shared links, and lane gates")
    p_hc.add_argument("--runtime-root", required=True)
    p_hc.add_argument("--expected-sha", required=True)
    p_hc.add_argument("--link", required=True)
    p_hc.add_argument("--shared-root")
    p_hc.add_argument("--pin-file")
    p_hc.add_argument("--node-bin")

    p_boot = sub.add_parser("bootstrap-baseline", help="One-time migration into releases/<sha> + current")
    p_boot.add_argument("--source-dir", required=True)
    p_boot.add_argument("--runtime-root", required=True)
    p_boot.add_argument("--sha", required=True)
    p_boot.add_argument("--shared-root")
    p_boot.add_argument("--pin-file")
    p_boot.add_argument("--node-bin")
    p_boot.add_argument("--repo", default="qw2811569/jcv-podcast")
    p_boot.add_argument("--branch", default="release/p3-drive-flow-v3")
    p_boot.add_argument("--component", default="podcast-runtime")
    p_boot.add_argument("--allow-existing-link", action="store_true")

    p_ver = sub.add_parser("verify", help="Verify an existing release directory")
    p_ver.add_argument("--release-dir", required=True)
    p_ver.add_argument("--shared-root")
    p_ver.add_argument("--allow-live-mutable", action="store_true")

    args = parser.parse_args(argv)
    try:
        if args.command == "preflight":
            rt = Path(args.runtime_root)
            sr = Path(args.shared_root) if args.shared_root else rt
            out = cmd_preflight(
                Path(args.source_dir),
                rt,
                sr,
                prev_sha=args.prev_sha,
                pin_file_arg=args.pin_file,
            )
        elif args.command == "prepare":
            rt = Path(args.runtime_root)
            sr = Path(args.shared_root) if args.shared_root else rt
            out = cmd_prepare(
                Path(args.source_dir),
                rt,
                Path(args.release_dir),
                args.sha,
                shared_root=sr,
                repo=args.repo,
                branch=args.branch,
                component=args.component,
            )
        elif args.command == "sync-mutable":
            out = {
                "ok": True,
                "phase": "sync-mutable",
                **_sync_mutable_for_release(Path(args.release_dir), Path(args.shared_root)),
            }
        elif args.command in ("activate", "rollback"):
            rt = Path(args.runtime_root)
            sr = Path(args.shared_root) if args.shared_root else rt
            out = _activate_common(
                rt,
                Path(args.target),
                Path(args.link),
                shared_root=sr,
                pin_file_arg=args.pin_file,
                phase=args.command,
            )
        elif args.command == "healthcheck":
            rt = Path(args.runtime_root)
            sr = Path(args.shared_root) if args.shared_root else rt
            out = cmd_healthcheck(
                rt,
                args.expected_sha,
                Path(args.link),
                shared_root=sr,
                pin_file_arg=args.pin_file,
                node_bin_arg=args.node_bin,
            )
        elif args.command == "bootstrap-baseline":
            rt = Path(args.runtime_root)
            sr = Path(args.shared_root) if args.shared_root else rt
            out = cmd_bootstrap_baseline(
                Path(args.source_dir),
                rt,
                args.sha,
                shared_root=sr,
                pin_file_arg=args.pin_file,
                node_bin_arg=args.node_bin,
                repo=args.repo,
                branch=args.branch,
                component=args.component,
                allow_existing_link=args.allow_existing_link,
            )
        else:
            sr = Path(args.shared_root) if args.shared_root else None
            ok, err, verified = verify_release_dir(
                Path(args.release_dir),
                shared_root=sr,
                allow_live_mutable=args.allow_live_mutable,
            )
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
