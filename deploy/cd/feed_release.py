#!/usr/bin/env python3
"""Lifecycle manager for podcast-drive-feed auto-CD (JP-106).

Stdlib only, Python 3.9+, safe for `python3 -I -B`.
Subcommands: preflight, prepare, activate, healthcheck, rollback.
Touches only the single launchd label and never touches feed state/runs/logs or old releases.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import plistlib
import pwd
import re
import runpy
import secrets
import shutil
import stat
import subprocess
import sys

PROD_RUNTIME_ROOT = "/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed"
PROD_LABEL = "jcv-podcast-drive-feed"
PROD_WORKSPACE_ROOT = "/Volumes/JCV-Projects/runtime/podcast-workspace/caa7535ec"
EXIT_BUSY = 75
EXIT_NEEDS_HUMAN = 76
SHA40_RE = re.compile(r"^[0-9a-f]{40}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
PINS_RE = re.compile(r"release=([0-9]+),clone=([0-9]+)")
JOURNAL_DIR_NAME = ".cd-journal"
ATTEMPT_FILE_NAME = "last-attempt.json"
STAGED_DIR_NAME = ".cd-state"
ALLOWED_PA_DIFF_INDICES = frozenset({4, 5, 7})


class FeedReleaseError(RuntimeError):
    def __init__(self, code: str, detail: str = "", *, exit_code: int = 1) -> None:
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code = code
        self.detail = detail or code
        self.exit_code = exit_code


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _fsync_dir(path: Path) -> None:
    fd = os.open(str(path), os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _atomic_write_bytes(path: Path, data: bytes, mode: int) -> None:
    if path.is_symlink():
        raise FeedReleaseError("UNSAFE_SYMLINK", f"refusing to write symlink: {path}")
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp")
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), mode)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        os.chmod(str(tmp), mode)
        os.replace(str(tmp), str(path))
    finally:
        if tmp.exists() or tmp.is_symlink():
            tmp.unlink()
    _fsync_dir(path.parent)


def _atomic_write_json(path: Path, doc: dict, mode: int = 0o600) -> None:
    _atomic_write_bytes(path, (json.dumps(doc, ensure_ascii=False, indent=2) + "\n").encode("utf-8"), mode)


def _atomic_symlink(target: Path, link: Path) -> None:
    link.parent.mkdir(parents=True, exist_ok=True)
    tmp = link.with_name(f".{link.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp")
    if tmp.exists() or tmp.is_symlink():
        tmp.unlink()
    os.symlink(str(target), str(tmp))
    try:
        os.replace(str(tmp), str(link))
    except BaseException:
        if tmp.is_symlink() or tmp.exists():
            tmp.unlink()
        raise
    _fsync_dir(link.parent)


def _read_regular_bytes(path: Path, label: str) -> bytes:
    try:
        st = path.lstat()
    except FileNotFoundError:
        raise FeedReleaseError("MISSING_FILE", f"{label} missing: {path}") from None
    except OSError as exc:
        raise FeedReleaseError("UNREADABLE_FILE", f"{label} unreadable: {type(exc).__name__}") from None
    if not stat.S_ISREG(st.st_mode):
        raise FeedReleaseError("UNSAFE_FILE", f"{label} is not a regular file: {path}")
    return path.read_bytes()


def _resolve_existing_ancestor(path: Path) -> Path:
    suffix: list[str] = []
    cur = path
    while True:
        if cur.exists() or cur.is_symlink():
            base = Path(os.path.realpath(cur))
            for part in reversed(suffix):
                base = base / part
            return base
        if cur == cur.parent:
            return Path(os.path.realpath(path))
        suffix.append(cur.name)
        cur = cur.parent


def _load_runtime_cfg(runtime_root: Path) -> dict:
    if runtime_root.is_symlink() or not runtime_root.is_absolute():
        raise FeedReleaseError("UNSAFE_RUNTIME_ROOT", str(runtime_root))
    real_rt = Path(os.path.realpath(runtime_root))
    real_prod = Path(os.path.realpath(PROD_RUNTIME_ROOT))
    acct_home = Path(pwd.getpwuid(os.getuid()).pw_dir)
    real_agents = Path(os.path.realpath(acct_home / "Library/LaunchAgents"))
    if real_rt == real_prod:
        return {
            "is_prod": True, "runtime_root": real_rt, "label": PROD_LABEL,
            "plist_path": acct_home / "Library/LaunchAgents" / f"{PROD_LABEL}.plist",
            "launchctl": "/bin/launchctl", "clone_dir": real_rt.parents[3],
            "installer_mode": "cli", "installer_cmd": None, "mirror_dir": None,
        }
    cfg_raw = _read_regular_bytes(runtime_root / ".cd-host-config.json", "host config")
    cfg = json.loads(cfg_raw.decode("utf-8"))
    label = cfg.get("label")
    if not isinstance(label, str) or not label or label == PROD_LABEL:
        raise FeedReleaseError("UNSAFE_TEST_LABEL", "non-prod label must be set and not production label")
    plist_raw = cfg.get("plist_path")
    if not isinstance(plist_raw, str) or not Path(plist_raw).is_absolute():
        raise FeedReleaseError("UNSAFE_TEST_TARGET", "plist_path must be absolute")
    plist_path = Path(plist_raw)
    resolved_plist = _resolve_existing_ancestor(plist_path)
    if resolved_plist == real_agents or real_agents in resolved_plist.parents:
        raise FeedReleaseError("UNSAFE_TEST_TARGET", "non-prod plist_path must be outside LaunchAgents")
    lctl = cfg.get("launchctl")
    if (not isinstance(lctl, str) or not Path(lctl).is_absolute() or not os.access(lctl, os.X_OK)
            or Path(lctl) == Path("/bin/launchctl")
            or Path(os.path.realpath(lctl)) == Path(os.path.realpath("/bin/launchctl"))):
        raise FeedReleaseError("UNSAFE_TEST_LAUNCHCTL", "non-prod launchctl must be an executable stub")
    clone_dir = Path(cfg["clone_dir"]) if cfg.get("clone_dir") else None
    mirror_dir = Path(cfg["mirror_dir"]) if cfg.get("mirror_dir") else None
    return {
        "is_prod": False, "runtime_root": real_rt, "label": label, "plist_path": plist_path,
        "launchctl": lctl, "clone_dir": clone_dir,
        "installer_mode": cfg.get("installer_mode", "import"),
        "installer_cmd": cfg.get("installer_cmd"), "mirror_dir": mirror_dir,
        "approved_install": cfg.get("approved_install"),
    }


def _pinned_module(source_dir: Path, missing: str = "PINNED_PYTHON_MISSING") -> dict:
    for root in (source_dir, Path(__file__).resolve().parents[2]):
        mod = root / "podcast/tools/lib/pinned_python.py"
        if mod.is_file() and not mod.is_symlink():
            return runpy.run_path(str(mod))
    raise FeedReleaseError(missing, "missing podcast/tools/lib/pinned_python.py")


def _resolve_prod_python(source_dir: Path) -> str:
    ns = _pinned_module(source_dir)
    try:
        return ns["resolve_pinned_python"](notify=False)
    except ns["PinnedPythonError"] as exc:
        raise FeedReleaseError(exc.code, str(exc)) from None


def _run_tls_check(source_dir: Path) -> None:
    ns = _pinned_module(source_dir, "PINNED_PYTHON_TLS_CHECK_MISSING")
    tls_err, tls_retry = ns["check_pinned_python_tls"](source_dir, "drive-feed")
    if tls_err:
        raise FeedReleaseError("PINNED_PYTHON_TLS_FAILED", tls_err, exit_code=EXIT_BUSY if tls_retry else 1)


def _build_prod_installer_cmd(tmp_repo: Path, sha: str, unit_out: Path, python_bin: str | None = None) -> list[str]:
    return [python_bin or _resolve_prod_python(tmp_repo), "-I", str(tmp_repo / "deploy/install-drive-feed.py"),
            "--platform", "macos", "--repository", str(tmp_repo), "--release-sha", sha,
            "--workspace-root", PROD_WORKSPACE_ROOT, "--unit-output", str(unit_out)]


def _extract_error_code(text: str) -> str:
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    if not lines:
        return "INSTALLER_ERROR"
    last = lines[-1]
    if last.startswith("STOPPED:"):
        last = last[len("STOPPED:"):].strip()
    code = last.split(":", 1)[0].strip()
    return code if re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", code) else "INSTALLER_ERROR"


def _install_rescue_entry(rt: Path) -> Path:
    src = Path(__file__).resolve()
    raw = _read_regular_bytes(src, "feed_release.py")
    digest = _sha256_bytes(raw)
    dest = rt / STAGED_DIR_NAME / "feed_release.py"
    _atomic_write_bytes(dest, raw, 0o500)
    if _sha256_bytes(_read_regular_bytes(dest, "rescue feed_release.py")) != digest:
        raise FeedReleaseError("RESCUE_COPY_MISMATCH", "rescue copy checksum mismatch")
    if stat.S_IMODE(dest.lstat().st_mode) != 0o500:
        raise FeedReleaseError("RESCUE_COPY_MODE", "rescue copy mode must be 0500")
    return dest


def _read_latest_journal(rt: Path) -> tuple[Path, dict] | None:
    latest_path = rt / JOURNAL_DIR_NAME / "latest.json"
    if not latest_path.exists():
        return None
    try:
        latest = json.loads(_read_regular_bytes(latest_path, "latest.json").decode("utf-8"))
        tx_id = latest["tx_id"]
        if not isinstance(tx_id, str) or "/" in tx_id or ".." in tx_id:
            raise ValueError("invalid tx_id")
        tx_dir = rt / JOURNAL_DIR_NAME / tx_id
        journal = json.loads(_read_regular_bytes(tx_dir / "journal.json", "journal.json").decode("utf-8"))
        if journal.get("schema") != "jcv.feed-cd-journal/v1" or journal.get("tx_id") != tx_id:
            raise ValueError("invalid journal schema")
    except Exception as exc:
        raise FeedReleaseError("CORRUPT_JOURNAL", type(exc).__name__) from None
    return tx_dir, journal


def _record_busy_attempt(rt: Path, target_sha: str) -> None:
    _atomic_write_json(rt / JOURNAL_DIR_NAME / ATTEMPT_FILE_NAME, {
        "schema": "jcv.feed-cd-attempt/v1", "target_sha": target_sha, "outcome": "BUSY", "at_utc": _utc_iso(),
    }, mode=0o600)


def _is_just_activated(rt: Path, expected_sha: str) -> bool:
    loaded = _read_latest_journal(rt)
    if loaded is None:
        return False
    _, journal = loaded
    if journal.get("state") != "COMPLETED" or journal.get("target_sha") != expected_sha:
        return False
    attempt_path = rt / JOURNAL_DIR_NAME / ATTEMPT_FILE_NAME
    if attempt_path.exists():
        try:
            attempt = json.loads(_read_regular_bytes(attempt_path, ATTEMPT_FILE_NAME).decode("utf-8"))
            if (attempt.get("outcome") == "BUSY"
                    and datetime.fromisoformat(attempt["at_utc"]) > datetime.fromisoformat(journal["completed_at_utc"])):
                return False
        except Exception as exc:
            raise FeedReleaseError("CORRUPT_JOURNAL", type(exc).__name__) from None
    return True


def _live_matches_sha(cfg: dict, rt: Path, current_link: Path, expected_sha: str) -> bool:
    if not SHA40_RE.fullmatch(expected_sha):
        return False
    rel = rt / "releases" / expected_sha
    try:
        _, doc = _load_plist(cfg["plist_path"], "live plist")
        _verify_plist_matches(doc, rel, expected_sha, cfg["clone_dir"])
    except FeedReleaseError:
        return False
    return (current_link.is_symlink() and Path(os.path.realpath(current_link)) == Path(os.path.realpath(rel))
            and _launchctl_state(cfg) in ("not_running", "running"))


def _launchctl(cfg: dict, *args: str, timeout: int = 30) -> subprocess.CompletedProcess:
    return subprocess.run([cfg["launchctl"], *args], capture_output=True, text=True, timeout=timeout, check=False)


def _launchctl_state(cfg: dict) -> str:
    proc = _launchctl(cfg, "print", f"gui/{os.getuid()}/{cfg['label']}")
    combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
    if proc.returncode == 0:
        if re.search(r"(?m)^\s*state\s*=\s*not running\s*$", proc.stdout or ""):
            return "not_running"
        if re.search(r"(?m)^\s*state\s*=\s*running\s*$", proc.stdout or ""):
            return "running"
        return "unknown"
    if "Could not find service" in combined:
        return "not_loaded"
    return "unknown"


def _set_dir_modes(root: Path, dir_mode: int) -> None:
    for cur, dirs, _ in os.walk(str(root), topdown=False, followlinks=False):
        for name in dirs:
            p = Path(cur) / name
            if not p.is_symlink():
                p.chmod(dir_mode)
    if not root.is_symlink() and root.is_dir():
        root.chmod(dir_mode)


def _verify_release_files(release_dir: Path) -> str:
    if release_dir.is_symlink() or not release_dir.is_dir():
        raise FeedReleaseError("RELEASE_DIR_INVALID", str(release_dir))
    sums_raw = _read_regular_bytes(release_dir / "SHA256SUMS", "SHA256SUMS")
    expected: dict[str, str] = {}
    for idx, line in enumerate(sums_raw.decode("utf-8").splitlines(), 1):
        if not line:
            continue
        parts = line.split("  ", 1)
        if len(parts) != 2 or not SHA256_RE.fullmatch(parts[0]):
            raise FeedReleaseError("SHA256SUMS_INVALID", f"bad line {idx}")
        rel = parts[1]
        if "\\" in rel or rel.startswith("/") or ".." in Path(rel).parts:
            raise FeedReleaseError("SHA256SUMS_UNSAFE_PATH", rel)
        expected[rel] = parts[0]
    real_root = Path(os.path.realpath(release_dir))
    for rel, exp in expected.items():
        target = release_dir / rel
        if target.is_symlink() or not target.is_file():
            raise FeedReleaseError("RELEASE_FILE_MISSING", rel)
        if real_root not in Path(os.path.realpath(target)).parents:
            raise FeedReleaseError("RELEASE_FILE_ESCAPES", rel)
        if _sha256_bytes(target.read_bytes()) != exp:
            raise FeedReleaseError("RELEASE_FILE_MISMATCH", rel)
    actual: set[str] = set()
    for cur, _, files in os.walk(str(release_dir), followlinks=False):
        for name in files:
            p = Path(cur) / name
            if p.is_symlink():
                raise FeedReleaseError("RELEASE_SYMLINK_FORBIDDEN", str(p.relative_to(release_dir)))
            rel = p.relative_to(release_dir).as_posix()
            if rel != "SHA256SUMS":
                actual.add(rel)
    if actual != set(expected):
        extra = sorted(actual - set(expected))
        raise FeedReleaseError("RELEASE_FILE_UNLISTED", ",".join(extra[:5]))
    return _sha256_bytes(sums_raw)


def _write_sums(release_dir: Path) -> str:
    rows: list[str] = []
    for cur, dirs, files in os.walk(str(release_dir), followlinks=False):
        dirs.sort()
        for name in sorted(files):
            p = Path(cur) / name
            rel = p.relative_to(release_dir).as_posix()
            if rel == "SHA256SUMS":
                continue
            rows.append(f"{_sha256_bytes(p.read_bytes())}  {rel}\n")
    sums_bytes = "".join(sorted(rows, key=lambda s: s.split("  ", 1)[1])).encode("utf-8")
    sums_path = release_dir / "SHA256SUMS"
    if sums_path.exists():
        sums_path.chmod(0o644)
    sums_path.write_bytes(sums_bytes)
    sums_path.chmod(0o444)
    return _sha256_bytes(sums_bytes)


def _load_plist(path: Path, label: str) -> tuple[bytes, dict]:
    raw = _read_regular_bytes(path, label)
    try:
        doc = plistlib.loads(raw)
    except Exception as exc:
        raise FeedReleaseError("PLIST_INVALID", f"{label}: {type(exc).__name__}") from None
    if not isinstance(doc, dict):
        raise FeedReleaseError("PLIST_INVALID", f"{label} is not a dict")
    return raw, doc


def _verify_plist_matches(doc: dict, release_dir: Path, expected_sha: str, clone_dir: Path | None) -> str:
    if not SHA40_RE.fullmatch(expected_sha) or release_dir.name != expected_sha:
        raise FeedReleaseError("INVALID_EXPECTED_SHA", expected_sha)
    sums_sha = _verify_release_files(release_dir)
    pa = doc.get("ProgramArguments")
    if not isinstance(pa, list) or len(pa) != 8:
        raise FeedReleaseError("PLIST_ARGV_INVALID", "expected 8 ProgramArguments")
    if pa[4] != str(release_dir):
        raise FeedReleaseError("PLIST_RELEASE_MISMATCH", "ProgramArguments[4] mismatch")
    if pa[5] != sums_sha:
        raise FeedReleaseError("PLIST_SUMS_MISMATCH", "ProgramArguments[5] mismatch")
    match = PINS_RE.fullmatch(str(pa[7]))
    if not match:
        raise FeedReleaseError("PLIST_PINS_INVALID", "ProgramArguments[7] format invalid")
    if int(match.group(1)) != release_dir.lstat().st_ino:
        raise FeedReleaseError("PLIST_RELEASE_INODE_MISMATCH", "release inode mismatch")
    if clone_dir is not None and clone_dir.exists() and int(match.group(2)) != clone_dir.lstat().st_ino:
        raise FeedReleaseError("PLIST_CLONE_INODE_MISMATCH", "clone inode mismatch")
    if doc.get("WorkingDirectory") != str(release_dir):
        raise FeedReleaseError("PLIST_WORKDIR_MISMATCH", "WorkingDirectory mismatch")
    return sums_sha


def _strict_eq(a: object, b: object) -> bool:
    if type(a) is not type(b):
        return False
    if isinstance(a, list):
        return len(a) == len(b) and all(_strict_eq(x, y) for x, y in zip(a, b))
    if isinstance(a, dict):
        return set(a) == set(b) and all(_strict_eq(a[k], b[k]) for k in a)
    return a == b


def diff_plist_fields(old: dict, new: dict) -> list[str]:
    """Return sorted field names that differ outside release slots and the one-way Python migration. Never returns values."""
    diffs: set[str] = set()
    for key in set(old) | set(new):
        if key == "WorkingDirectory":
            if key not in old or key not in new:
                diffs.add(key)
            continue
        if key not in old or key not in new:
            diffs.add(key)
            continue
        if key == "ProgramArguments":
            oa, na = old[key], new[key]
            if not isinstance(oa, list) or not isinstance(na, list) or len(oa) != len(na):
                diffs.add(key)
            else:
                for idx, (ov, nv) in enumerate(zip(oa, na)):
                    if idx in ALLOWED_PA_DIFF_INDICES or _strict_eq(ov, nv):
                        continue
                    if idx == 0 and ov == "/opt/homebrew/bin/python3":
                        pinned = _pinned_module(Path(__file__).resolve().parents[2])["get_pinned_python_path"]()
                        if pinned and nv == pinned:
                            continue
                    diffs.add(f"ProgramArguments[{idx}]")
        elif key == "EnvironmentVariables":
            oe, ne = old[key], new[key]
            if not isinstance(oe, dict) or not isinstance(ne, dict):
                diffs.add(key)
            else:
                for ek in set(oe) | set(ne):
                    if ek not in oe or ek not in ne or not _strict_eq(oe[ek], ne[ek]):
                        diffs.add(f"EnvironmentVariables.{ek}")
        elif not _strict_eq(old[key], new[key]):
            diffs.add(key)
    return sorted(diffs)


def _run_probe(doc: dict, mode: str, timeout: int = 300) -> tuple[int, str, str]:
    pa = doc["ProgramArguments"]
    env = {str(k): str(v) for k, v in doc.get("EnvironmentVariables", {}).items()}
    proc = subprocess.run([*pa, mode], env=env, cwd=pa[4], capture_output=True, text=True, timeout=timeout, check=False)
    return proc.returncode, proc.stdout or "", proc.stderr or ""


def _staged_plist_path(runtime_root: Path, sha: str) -> Path:
    return runtime_root / STAGED_DIR_NAME / "staged" / sha / "jcv-podcast-drive-feed.plist"


def _find_mirror(cfg: dict, source_dir: Path, repo: str, sha: str) -> Path:
    cands: list[Path] = []
    if cfg.get("mirror_dir"):
        cands.append(Path(cfg["mirror_dir"]))
    slug = repo.replace("/", "__")
    if len(source_dir.parents) >= 3:
        mirrors_root = source_dir.parents[2] / "mirrors"
        cands.append(mirrors_root / f"{slug}.git")
        if mirrors_root.is_dir():
            cands.extend(sorted(mirrors_root.glob(f"{slug}*.git")))
    cands.append(source_dir)
    for cand in cands:
        if not cand.exists() or not ((cand / ".git").exists() or (cand / "HEAD").is_file()):
            continue
        chk = subprocess.run(["git", "-C", str(cand), "cat-file", "-e", f"{sha}^{{commit}}"],
                             capture_output=True, check=False)
        if chk.returncode == 0:
            return cand
    raise FeedReleaseError("GIT_MIRROR_MISSING", f"no git mirror contains {sha}")


def _cleanup_dir(path: Path) -> None:
    if path.is_symlink():
        path.unlink()
    elif path.exists():
        _set_dir_modes(path, 0o755)
        shutil.rmtree(str(path), ignore_errors=False)


def _write_journal(tx_dir: Path, journal: dict) -> None:
    _atomic_write_json(tx_dir / "journal.json", journal, mode=0o600)


def _restore_from_journal(cfg: dict, runtime_root: Path, current_link: Path, tx_dir: Path, journal: dict) -> dict:
    backup_path = tx_dir / "backup.plist"
    backup_bytes = _read_regular_bytes(backup_path, "backup.plist")
    if _sha256_bytes(backup_bytes) != journal.get("backup_sha256"):
        raise FeedReleaseError("BACKUP_SHA_MISMATCH", "backup.plist checksum mismatch")
    backup_doc = plistlib.loads(backup_bytes)
    prev_sha = journal["prev_sha"]
    prev_rel = Path(journal["prev_release_dir"])
    _verify_plist_matches(backup_doc, prev_rel, prev_sha, cfg["clone_dir"])
    if Path(journal["plist_path"]) != cfg["plist_path"] or journal["label"] != cfg["label"]:
        raise FeedReleaseError("JOURNAL_TARGET_MISMATCH", "journal target does not match runtime config")
    state = _launchctl_state(cfg)
    if state == "running":
        raise FeedReleaseError("LABEL_RUNNING", "job is running; refusing to interrupt")
    if state == "unknown":
        raise FeedReleaseError("LABEL_STATE_UNKNOWN", "launchctl state is unknown")
    if state == "not_running":
        proc = _launchctl(cfg, "bootout", f"gui/{os.getuid()}/{cfg['label']}")
        if proc.returncode != 0:
            raise FeedReleaseError("ROLLBACK_BOOTOUT_FAILED", f"rc={proc.returncode}")
    _atomic_write_bytes(cfg["plist_path"], backup_bytes, 0o600)
    boot = _launchctl(cfg, "bootstrap", f"gui/{os.getuid()}", str(cfg["plist_path"]))
    if boot.returncode != 0:
        raise FeedReleaseError("ROLLBACK_BOOTSTRAP_FAILED", f"rc={boot.returncode}")
    _atomic_symlink(prev_rel, current_link)
    live_bytes, live_doc = _load_plist(cfg["plist_path"], "live plist")
    if live_bytes != backup_bytes:
        raise FeedReleaseError("ROLLBACK_PLIST_MISMATCH", "restored plist bytes differ")
    _verify_plist_matches(live_doc, prev_rel, prev_sha, cfg["clone_dir"])
    rc, out, _ = _run_probe(live_doc, "--probe-launch")
    if rc != 0 or "VERIFIED_ONLY" not in out:
        raise FeedReleaseError("ROLLBACK_PROBE_FAILED", f"probe-launch rc={rc}")
    if _launchctl_state(cfg) != "not_running":
        raise FeedReleaseError("ROLLBACK_NOT_LOADED", "service is not loaded idle after rollback")
    journal["state"] = "ROLLED_BACK"
    journal["rolled_back_at_utc"] = _utc_iso()
    _write_journal(tx_dir, journal)
    return {"ok": True, "status": "ROLLED_BACK", "prev_sha": prev_sha}


def cmd_preflight(args: argparse.Namespace) -> dict:
    cfg = _load_runtime_cfg(Path(args.runtime_root))
    if not SHA40_RE.fullmatch(args.prev_sha):
        raise FeedReleaseError("INVALID_PREV_SHA", args.prev_sha)
    state = _launchctl_state(cfg)
    if state == "running":
        raise FeedReleaseError("LABEL_RUNNING", "job is running", exit_code=EXIT_BUSY)
    if state != "not_running":
        raise FeedReleaseError("LABEL_NOT_READY", f"launchctl state={state}")
    _, doc = _load_plist(cfg["plist_path"], "live plist")
    prev_rel = cfg["runtime_root"] / "releases" / args.prev_sha
    _verify_plist_matches(doc, prev_rel, args.prev_sha, cfg["clone_dir"])
    return {"ok": True, "phase": "preflight", "prev_sha": args.prev_sha}


def cmd_prepare(args: argparse.Namespace) -> dict:
    cfg = _load_runtime_cfg(Path(args.runtime_root))
    rt = cfg["runtime_root"]
    sha, prev_sha = args.sha, args.prev_sha
    if not SHA40_RE.fullmatch(sha) or not SHA40_RE.fullmatch(prev_sha):
        raise FeedReleaseError("INVALID_SHA", "sha and prev_sha must be 40-char hex")
    source_dir, release_dir = Path(args.source_dir), Path(os.path.realpath(args.release_dir))
    _, old_doc = _load_plist(cfg["plist_path"], "live plist")
    _verify_plist_matches(old_doc, rt / "releases" / prev_sha, prev_sha, cfg["clone_dir"])
    unit_out = rt / STAGED_DIR_NAME / "staged" / sha
    _cleanup_dir(unit_out)
    unit_out.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    mirror_dir = _find_mirror(cfg, source_dir, args.repo, sha)
    src_base = rt / STAGED_DIR_NAME / "src"
    _cleanup_dir(src_base)
    src_base.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp_repo = src_base / f"repo-{sha[:12]}-{secrets.token_hex(3)}"
    try:
        subprocess.run(["git", "clone", "--quiet", "--shared", "--no-checkout", str(mirror_dir), str(tmp_repo)], check=True)
        subprocess.run(["git", "-C", str(tmp_repo), "-c", "core.hooksPath=/dev/null", "sparse-checkout", "set", "--no-cone",
                        "/deploy/", "/podcast/tools/lib/pinned_python.py", "/podcast/tools/lib/pinned-python.json",
                        "/podcast/tools/check-pinned-python-tls.py"], check=True)
        subprocess.run(["git", "-C", str(tmp_repo), "-c", "core.hooksPath=/dev/null", "checkout", "--quiet", "--detach", sha], check=True)
        st_proc = subprocess.run(["git", "-C", str(tmp_repo), "status", "--porcelain=v1", "--untracked-files=all"],
                                 capture_output=True, text=True, check=True)
        if st_proc.stdout.strip():
            raise FeedReleaseError("PREPARE_WORKTREE_DIRTY", "temporary worktree is not clean")
        mode = cfg["installer_mode"]
        if mode == "import":
            approved = cfg.get("approved_install")
            if not isinstance(approved, dict):
                raise FeedReleaseError("APPROVED_INSTALL_MISSING", "non-prod import mode requires approved_install")
            mod = runpy.run_path(str(tmp_repo / "deploy/install-drive-feed.py"))
            mac = {
                "home": Path(approved["home"]), "python": Path(approved["python"]),
                "runtime_path": approved["runtime_path"], "workspace": Path(approved["workspace"]),
                "env_file": Path(approved["env_file"]),
            }
            mod["materialize"](tmp_repo, sha, rt / "releases", unit_out, mac=mac, approved_releases_root=rt / "releases")
            cand_path = unit_out / "jcv-podcast-drive-feed.plist"
            cand_doc = plistlib.loads(cand_path.read_bytes())
            cand_doc["Label"] = cfg["label"]
            cand_path.write_bytes(plistlib.dumps(cand_doc))
        elif mode == "command":
            proc = subprocess.run([*cfg["installer_cmd"], "--repository", str(tmp_repo), "--release-sha", sha,
                                   "--releases-root", str(rt / "releases"), "--unit-output", str(unit_out)],
                                  capture_output=True, text=True, check=False)
            if proc.returncode != 0:
                raise FeedReleaseError("INSTALLER_FAILED", _extract_error_code(proc.stderr or proc.stdout))
        else:
            prod_py = _resolve_prod_python(source_dir)
            _run_tls_check(source_dir)
            proc = subprocess.run(_build_prod_installer_cmd(tmp_repo, sha, unit_out, prod_py),
                                  capture_output=True, text=True, check=False)
            if proc.returncode != 0:
                raise FeedReleaseError("INSTALLER_FAILED", _extract_error_code(proc.stderr or proc.stdout))
    finally:
        _cleanup_dir(src_base)
    _verify_release_files(release_dir)
    _set_dir_modes(release_dir, 0o755)
    _atomic_write_json(release_dir / ".jcv-release-manifest.json", {
        "schema": "jcv.release-manifest/v1", "repo": args.repo, "release_branch": args.branch,
        "component": args.component, "sha": sha, "built_at_utc": _utc_iso(),
    }, mode=0o444)
    dst_self = release_dir / "deploy/cd/feed_release.py"
    dst_self.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
    dst_self.write_bytes((source_dir / "deploy/cd/feed_release.py").read_bytes())
    dst_self.chmod(0o444)
    new_sums = _write_sums(release_dir)
    _verify_release_files(release_dir)
    cand_path = _staged_plist_path(rt, sha)
    _, cand_doc = _load_plist(cand_path, "staged plist")
    cand_doc["ProgramArguments"][5] = new_sums
    _atomic_write_bytes(cand_path, plistlib.dumps(cand_doc), 0o600)
    _verify_plist_matches(cand_doc, release_dir, sha, cfg["clone_dir"])
    extra_diffs = diff_plist_fields(old_doc, cand_doc)
    if extra_diffs:
        _cleanup_dir(release_dir)
        _cleanup_dir(unit_out)
        msg = "PLIST_DIFF_REQUIRES_HUMAN: " + ", ".join(extra_diffs)
        print(msg)
        print(msg, file=sys.stderr)
        return {"_exit": EXIT_NEEDS_HUMAN, "ok": False, "diff_fields": extra_diffs}
    return {"ok": True, "phase": "prepare", "sha": sha, "sums_sha256": new_sums}


def cmd_activate(args: argparse.Namespace) -> dict:
    cfg = _load_runtime_cfg(Path(args.runtime_root))
    rt, sha, prev_sha = cfg["runtime_root"], args.sha, args.prev_sha
    release_dir, current_link = Path(os.path.realpath(args.release_dir)), Path(args.link)
    prev_rel = rt / "releases" / prev_sha
    old_bytes, old_doc = _load_plist(cfg["plist_path"], "live plist")
    _verify_plist_matches(old_doc, prev_rel, prev_sha, cfg["clone_dir"])
    cand_bytes, cand_doc = _load_plist(_staged_plist_path(rt, sha), "staged plist")
    _verify_plist_matches(cand_doc, release_dir, sha, cfg["clone_dir"])
    extra_diffs = diff_plist_fields(old_doc, cand_doc)
    if extra_diffs:
        raise FeedReleaseError("PLIST_DIFF_UNEXPECTED", ", ".join(extra_diffs))
    state = _launchctl_state(cfg)
    if state == "running":
        _record_busy_attempt(rt, sha)
        raise FeedReleaseError("LABEL_RUNNING", "job is running", exit_code=EXIT_BUSY)
    if state != "not_running":
        raise FeedReleaseError("LABEL_NOT_READY", f"launchctl state={state}")
    tx_id = f"tx-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}-{sha[:12]}-{secrets.token_hex(3)}"
    tx_dir = rt / JOURNAL_DIR_NAME / tx_id
    tx_dir.mkdir(parents=True, exist_ok=False, mode=0o700)
    _atomic_write_bytes(tx_dir / "backup.plist", old_bytes, 0o600)
    journal = {
        "schema": "jcv.feed-cd-journal/v1", "tx_id": tx_id, "state": "PREPARING", "mutated": False,
        "prev_sha": prev_sha, "target_sha": sha, "prev_release_dir": str(prev_rel),
        "release_dir": str(release_dir), "plist_path": str(cfg["plist_path"]), "label": cfg["label"],
        "backup_sha256": _sha256_bytes(old_bytes), "started_at_utc": _utc_iso(),
    }
    _write_journal(tx_dir, journal)
    _install_rescue_entry(rt)
    state = _launchctl_state(cfg)
    if state == "running":
        journal["state"] = "ABORTED"
        _write_journal(tx_dir, journal)
        _record_busy_attempt(rt, sha)
        raise FeedReleaseError("LABEL_RUNNING", "job started before bootout", exit_code=EXIT_BUSY)
    if state != "not_running":
        journal["state"] = "ABORTED"
        _write_journal(tx_dir, journal)
        raise FeedReleaseError("LABEL_NOT_READY", f"launchctl state={state}")
    journal["state"] = "BOOTOUT_STARTED"
    journal["mutated"] = True
    _write_journal(tx_dir, journal)
    _atomic_write_json(rt / JOURNAL_DIR_NAME / "latest.json", {"tx_id": tx_id}, mode=0o600)
    try:
        bo = _launchctl(cfg, "bootout", f"gui/{os.getuid()}/{cfg['label']}")
        if bo.returncode != 0:
            raise FeedReleaseError("BOOTOUT_FAILED", f"rc={bo.returncode}")
        journal["state"] = "BOOTED_OUT"
        _write_journal(tx_dir, journal)
        _atomic_write_bytes(cfg["plist_path"], cand_bytes, 0o600)
        journal["state"] = "PLIST_PLACED"
        _write_journal(tx_dir, journal)
        bs = _launchctl(cfg, "bootstrap", f"gui/{os.getuid()}", str(cfg["plist_path"]))
        if bs.returncode != 0:
            raise FeedReleaseError("BOOTSTRAP_FAILED", f"rc={bs.returncode}")
        journal["state"] = "BOOTSTRAPPED"
        _write_journal(tx_dir, journal)
        _atomic_symlink(release_dir, current_link)
        _set_dir_modes(release_dir, 0o555)
        journal["state"] = "COMPLETED"
        journal["completed_at_utc"] = _utc_iso()
        _write_journal(tx_dir, journal)
    except Exception as exc:
        err_code = exc.code if isinstance(exc, FeedReleaseError) else type(exc).__name__
        journal["state"] = "FAILED"
        journal["error"] = err_code
        _write_journal(tx_dir, journal)
        try:
            _restore_from_journal(cfg, rt, current_link, tx_dir, journal)
        except Exception as rb_exc:
            rb_code = rb_exc.code if isinstance(rb_exc, FeedReleaseError) else type(rb_exc).__name__
            raise FeedReleaseError("ACTIVATE_AND_ROLLBACK_FAILED", f"{err_code}; rollback={rb_code}") from None
        raise FeedReleaseError("ACTIVATE_FAILED_ROLLED_BACK", err_code) from None
    return {"ok": True, "phase": "activate", "sha": sha, "tx_id": tx_id}


def cmd_healthcheck(args: argparse.Namespace) -> dict:
    cfg = _load_runtime_cfg(Path(args.runtime_root))
    release_dir, current_link = Path(os.path.realpath(args.release_dir)), Path(args.link)
    _, doc = _load_plist(cfg["plist_path"], "live plist")
    _verify_plist_matches(doc, release_dir, args.expected_sha, cfg["clone_dir"])
    if not current_link.is_symlink() or Path(os.path.realpath(current_link)) != release_dir:
        raise FeedReleaseError("CURRENT_LINK_MISMATCH", "current symlink does not match release_dir")
    state = _launchctl_state(cfg)
    if state not in ("not_running", "running"):
        raise FeedReleaseError("LABEL_NOT_LOADED", f"launchctl state={state}")
    if state == "running":
        if _is_just_activated(cfg["runtime_root"], args.expected_sha):
            raise FeedReleaseError("LABEL_NOT_IDLE", "launchctl state=running")
        return {"ok": True, "phase": "healthcheck", "sha": args.expected_sha, "state": "running"}
    rc_cfg, _, _ = _run_probe(doc, "--probe-config")
    if rc_cfg != 0:
        raise FeedReleaseError("PROBE_CONFIG_FAILED", f"rc={rc_cfg}")
    rc_lch, out_lch, _ = _run_probe(doc, "--probe-launch")
    if rc_lch != 0 or "VERIFIED_ONLY" not in out_lch:
        raise FeedReleaseError("PROBE_LAUNCH_FAILED", f"rc={rc_lch}")
    return {"ok": True, "phase": "healthcheck", "sha": args.expected_sha, "state": state}


def cmd_rollback(args: argparse.Namespace) -> dict:
    cfg = _load_runtime_cfg(Path(args.runtime_root))
    rt, current_link = cfg["runtime_root"], Path(args.link)
    loaded = _read_latest_journal(rt)
    if args.prev_sha and _live_matches_sha(cfg, rt, current_link, args.prev_sha):
        if (loaded is not None and loaded[1].get("mutated") is True
                and loaded[1].get("prev_sha") == args.prev_sha
                and loaded[1].get("state") != "ROLLED_BACK"):
            tx_dir, journal = loaded
            _, live_doc = _load_plist(cfg["plist_path"], "live plist")
            try:
                rc, out, _ = _run_probe(live_doc, "--probe-launch")
            except (subprocess.TimeoutExpired, OSError) as exc:
                raise FeedReleaseError("ROLLBACK_PROBE_FAILED", f"probe-launch {type(exc).__name__}") from None
            if rc != 0 or "VERIFIED_ONLY" not in out:
                raise FeedReleaseError("ROLLBACK_PROBE_FAILED", f"probe-launch rc={rc}")
            journal["state"] = "ROLLED_BACK"
            journal["rolled_back_at_utc"] = _utc_iso()
            _write_journal(tx_dir, journal)
            return {"ok": True, "status": "ROLLED_BACK", "prev_sha": args.prev_sha}
        return {"ok": True, "status": "NOTHING_TO_ROLL_BACK", "prev_sha": args.prev_sha}
    if loaded is None:
        if args.prev_sha:
            raise FeedReleaseError("NO_ROLLBACK_JOURNAL", f"no journal for {args.prev_sha}")
        return {"ok": True, "status": "NOTHING_TO_ROLL_BACK"}
    tx_dir, journal = loaded
    tx_id = journal["tx_id"]
    if journal.get("mutated") is False:
        return {"ok": True, "status": "NOTHING_TO_ROLL_BACK", "tx_id": tx_id}
    if args.prev_sha and journal.get("prev_sha") != args.prev_sha:
        raise FeedReleaseError("JOURNAL_PREV_SHA_MISMATCH", f"latest prev_sha={journal.get('prev_sha')} != {args.prev_sha}")
    backup_bytes = _read_regular_bytes(tx_dir / "backup.plist", "backup.plist")
    prev_rel = Path(journal["prev_release_dir"])
    if (journal.get("state") == "ROLLED_BACK" and cfg["plist_path"].is_file()
            and not cfg["plist_path"].is_symlink() and cfg["plist_path"].read_bytes() == backup_bytes
            and _launchctl_state(cfg) == "not_running"
            and current_link.is_symlink() and Path(os.path.realpath(current_link)) == Path(os.path.realpath(prev_rel))):
        return {"ok": True, "status": "ALREADY_ROLLED_BACK", "prev_sha": journal["prev_sha"]}
    return _restore_from_journal(cfg, rt, current_link, tx_dir, journal)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="podcast-drive-feed CD lifecycle manager")
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("preflight")
    p.add_argument("--runtime-root", required=True)
    p.add_argument("--prev-sha", default="")
    p = sub.add_parser("prepare")
    p.add_argument("--source-dir", required=True)
    p.add_argument("--runtime-root", required=True)
    p.add_argument("--release-dir", required=True)
    p.add_argument("--sha", required=True)
    p.add_argument("--prev-sha", default="")
    p.add_argument("--repo", default="qw2811569/jcv-podcast")
    p.add_argument("--branch", default="base/jp73-drive-feed")
    p.add_argument("--component", default="podcast-drive-feed")
    p = sub.add_parser("activate")
    p.add_argument("--runtime-root", required=True)
    p.add_argument("--release-dir", required=True)
    p.add_argument("--link", required=True)
    p.add_argument("--sha", required=True)
    p.add_argument("--prev-sha", default="")
    p = sub.add_parser("healthcheck")
    p.add_argument("--runtime-root", required=True)
    p.add_argument("--release-dir", required=True)
    p.add_argument("--link", required=True)
    p.add_argument("--expected-sha", required=True)
    p = sub.add_parser("rollback")
    p.add_argument("--runtime-root", required=True)
    p.add_argument("--prev-release-dir", default="")
    p.add_argument("--link", required=True)
    p.add_argument("--prev-sha", default="")
    args = parser.parse_args(argv)
    dispatch = {"preflight": cmd_preflight, "prepare": cmd_prepare, "activate": cmd_activate,
                "healthcheck": cmd_healthcheck, "rollback": cmd_rollback}
    try:
        out = dispatch[args.command](args)
    except FeedReleaseError as exc:
        print(json.dumps({"ok": False, "command": args.command, "code": exc.code, "error": exc.detail}, ensure_ascii=False), file=sys.stderr)
        return exc.exit_code
    except Exception as exc:
        print(json.dumps({"ok": False, "command": args.command, "code": "UNEXPECTED_ERROR", "error": type(exc).__name__}, ensure_ascii=False), file=sys.stderr)
        return 1
    exit_code = int(out.pop("_exit", 0))
    if exit_code == 0:
        print(json.dumps(out, ensure_ascii=False))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
