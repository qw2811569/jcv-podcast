#!/usr/bin/env python3
"""Offline tests for jcv-podcast mac-mini CD contract, Option 1 journaled projection,
real SIGKILL step recovery, rejection+rollback safety, fail-closed launchd/lock guards,
CRLF pin preservation, healthcheck timeouts, and blackout windows.
"""
from __future__ import annotations

import argparse
import builtins
from contextlib import contextmanager, redirect_stderr
from datetime import datetime, timedelta, timezone
import errno
import fcntl
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest

REPO_ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("PODCAST_PYTHON_BIN", sys.executable)
RELEASE_PY = REPO_ROOT / "deploy" / "cd" / "release.py"
CD_JSON = REPO_ROOT / "deploy" / "cd.json"
JCV_OPS_PULLER = Path(os.environ.get("JCV_OPS_PULLER_PATH") or "/Volumes/JCV-Projects/app/jcv-ops/macmini/cd-puller/cd_puller.py")

spec = importlib.util.spec_from_file_location("cd_release", RELEASE_PY)
cd_release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cd_release)

# ---------------------------------------------------------------------------
# Pinned verbatim copy of `evaluate_blackout` & helpers for offline CI where
# `jcv-ops` is not checked out.
# Source repo   : qw2811569/jcv-ops
# Source file   : macmini/cd-puller/cd_puller.py (+ validate_contract.py WEEKDAY_NAMES)
# Source commit : cbc7aa99ff4b93461d91936ee8222270ec8be3ff
# File SHA-256  : 0c694743633b46e7c9ecb4c59db748dd486bc1aef81a11aa7a9aecc513267a51
# Locally on mac-mini when JCV_OPS_PULLER exists, tests run BOTH live and vendored.
# ---------------------------------------------------------------------------
TAIPEI_TZ = timezone(timedelta(hours=8))
WEEKDAY_NAMES = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def _parse_iso_dt(raw: str) -> datetime:
    text = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        raise ValueError(f"timestamp missing timezone: {raw!r}")
    return dt


def _normalize_weekdays(raw_weekdays: list | None) -> set[int]:
    if not raw_weekdays:
        return {0, 1, 2, 3, 4, 5, 6}
    return {WEEKDAY_NAMES[w.lower()] if isinstance(w, str) else int(w) for w in raw_weekdays}


def _vendored_evaluate_blackout(now_utc: datetime, windows: list[dict], budget_sec: int) -> dict:
    """Check whether `now_utc` falls inside any window or within `budget_sec` before one."""
    now_utc = now_utc.astimezone(timezone.utc)
    now_tpe = now_utc.astimezone(TAIPEI_TZ)
    in_blackout = False
    active_reason: str | None = None
    min_until: float | None = None
    upcoming_reason: str | None = None

    for win in windows:
        kind = win["kind"]
        reason = win.get("reason") or f"{kind}_window"
        if kind == "weekly":
            weekdays = _normalize_weekdays(win.get("weekdays"))
            sh, sm = (int(x) for x in win["start"].split(":"))
            eh, em = (int(x) for x in win["end"].split(":"))
            base_date = now_tpe.date()
            for day_offset in (-1, 0, 1, 2):
                day = base_date + timedelta(days=day_offset)
                if day.weekday() not in weekdays:
                    continue
                start_dt = datetime(day.year, day.month, day.day, sh, sm, tzinfo=TAIPEI_TZ)
                end_dt = datetime(day.year, day.month, day.day, eh, em, tzinfo=TAIPEI_TZ)
                if end_dt <= start_dt:
                    end_dt += timedelta(days=1)
                if start_dt <= now_tpe < end_dt:
                    in_blackout, active_reason = True, reason
                    break
                if start_dt > now_tpe:
                    delta = (start_dt - now_tpe).total_seconds()
                    if min_until is None or delta < min_until:
                        min_until, upcoming_reason = delta, reason
        elif kind == "hourly":
            s_min, e_min = int(win["start_minute"]), int(win["end_minute"])
            hour_base = now_tpe.replace(minute=0, second=0, microsecond=0)
            for hour_offset in (0, 1):
                base_hr = hour_base + timedelta(hours=hour_offset)
                start_dt = base_hr + timedelta(minutes=s_min)
                end_dt = base_hr + timedelta(minutes=e_min)
                if start_dt <= now_tpe < end_dt:
                    in_blackout, active_reason = True, reason
                    break
                if start_dt > now_tpe:
                    delta = (start_dt - now_tpe).total_seconds()
                    if min_until is None or delta < min_until:
                        min_until, upcoming_reason = delta, reason
        elif kind == "once":
            start_dt = _parse_iso_dt(win["start_iso"]).astimezone(timezone.utc)
            end_dt = _parse_iso_dt(win["end_iso"]).astimezone(timezone.utc)
            if start_dt <= now_utc < end_dt:
                in_blackout, active_reason = True, reason
            elif start_dt > now_utc:
                delta = (start_dt - now_utc).total_seconds()
                if min_until is None or delta < min_until:
                    min_until, upcoming_reason = delta, reason
        if in_blackout:
            break

    if in_blackout:
        return {"allowed": False, "in_blackout": True, "seconds_until_blackout": 0, "window_reason": active_reason}
    if min_until is not None and min_until <= float(budget_sec):
        return {"allowed": False, "in_blackout": False, "seconds_until_blackout": int(min_until), "window_reason": f"即將進入禁止窗（{upcoming_reason}，剩餘 {int(min_until)}s <= budget {budget_sec}s）"}
    return {"allowed": True, "in_blackout": False, "seconds_until_blackout": int(min_until) if min_until is not None else None, "window_reason": None}


def _strip_dot_slash(text: str) -> str:
    out = str(text)
    while out.startswith("./"):
        out = out[2:]
    return out


def _glob_to_regex(pattern: str) -> re.Pattern:
    pat = _strip_dot_slash(pattern)
    if pat.endswith("/"):
        return re.compile("^" + re.escape(pat.rstrip("/")) + "(?:/.*)?$")
    parts: list[str] = ["^"]
    i = 0
    n = len(pat)
    while i < n:
        if pat.startswith("**/", i):
            parts.append("(?:.*/)?")
            i += 3
        elif pat.startswith("**", i):
            parts.append(".*")
            i += 2
        elif pat[i] == "*":
            parts.append("[^/]*")
            i += 1
        elif pat[i] == "?":
            parts.append("[^/]")
            i += 1
        else:
            parts.append(re.escape(pat[i]))
            i += 1
    parts.append("$")
    return re.compile("".join(parts))


def _vendored_match_path_pattern(rel_path: str, pattern: str) -> bool:
    clean = _strip_dot_slash(rel_path)
    return _glob_to_regex(pattern).fullmatch(clean) is not None


FIXTURE_TICK_OK_TEMPLATE = """#!/usr/bin/env python3
import argparse, hashlib, json, os, socket, sys
from pathlib import Path
p = argparse.ArgumentParser()
p.add_argument("--runtime-contract", required=True)
p.add_argument("--verify-only", action="store_true")
args = p.parse_args()
if not args.verify_only:
    sys.exit(2)
contract = json.loads(Path(args.runtime_contract).read_text(encoding="utf-8"))
host = socket.gethostname().split(".")[0]
if contract.get("host") != host or contract.get("identity") != {{"host": host}}:
    sys.stderr.write("RUNTIME_FORMAL_HOST_REQUIRED\\n")
    sys.exit(1)
rt = Path(contract["podcast_dir"]).parent
m_sha = hashlib.sha256((rt / "deploy/vm-runtime-manifest.json").read_bytes()).hexdigest()
c_sha = hashlib.sha256((rt / ".podcast-local.json").read_bytes()).hexdigest()
if os.environ.get("PODCAST_VM_MANIFEST_SHA256") != m_sha or os.environ.get("PODCAST_VM_CONFIG_SHA256") != c_sha:
    sys.stderr.write("VM_RUNTIME_PIN_MISMATCH\\n")
    sys.exit(1)
print(json.dumps({{"status": "VERIFIED_ONLY", "host": host}}))
"""

FIXTURE_TICK_FAIL_PY = """#!/usr/bin/env python3
import sys
sys.stderr.write("RUNTIME_FORMAL_HOST_REQUIRED: simulated non-mac-mini host\\n")
sys.exit(1)
"""

FIXTURE_TLS_SCRIPTS = {
    "import_error": "import sys\nraise ImportError('cannot load _ssl')\n",
    "ok": """#!/usr/bin/env python3
import sys
import json
from pathlib import Path
config = Path(__file__).parent / "lib/pinned-python.json"
for host in json.loads(config.read_text(encoding="utf-8"))["tls_hosts"][sys.argv[1]]:
    print(f"{host}｜通｜ok")
""",
    "timeout": "#!/usr/bin/env python3\nimport sys\nprint('www.twse.com.tw｜不通｜TimeoutError: timed out')\nsys.exit(1)\n",
    "cert": "#!/usr/bin/env python3\nimport sys\nprint('www.twse.com.tw｜不通｜SSLCertVerificationError: Missing Subject Key Identifier')\nsys.exit(2)\n",
    "cafile": "#!/usr/bin/env python3\nimport sys\nprint('TLS_ENV｜不通｜cafile 不在工具資料夾底下')\nsys.exit(2)\n",
}


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _build_source_tree(
    dest: Path,
    *,
    bump_comment: str | None = None,
    include_old_helper: bool = False,
    add_new_helper: bool = False,
    fail_tick: bool = False,
    tls_mode: str = "ok",
    compact_manifest: bool = False,
    localize_runtime_root: Path | None = None,
) -> None:
    manifest = json.loads((REPO_ROOT / "deploy" / "vm-runtime-manifest.json").read_text(encoding="utf-8"))
    for row in manifest["files"]:
        rel = row["path"]
        src, dst = REPO_ROOT / rel, dest / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(str(src), str(dst))
        os.chmod(str(dst), 0o755 if (os.stat(str(src)).st_mode & 0o111) else 0o644)
    for rel in ("deploy/cd/release.py", "deploy/runtime-external-inputs.json", "deploy/vm-runtime-manifest.json"):
        src, dst = REPO_ROOT / rel, dest / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(str(src), str(dst))
        os.chmod(str(dst), 0o755 if rel.endswith(".py") else 0o644)

    tick_path = dest / "podcast" / "tools" / "run-drive-receive-tick.py"
    tick_path.write_text(FIXTURE_TICK_FAIL_PY if fail_tick else FIXTURE_TICK_OK_TEMPLATE.format(), encoding="utf-8")
    os.chmod(str(tick_path), 0o755)
    tls_path = dest / "podcast" / "tools" / "check-pinned-python-tls.py"
    tls_script = FIXTURE_TLS_SCRIPTS[tls_mode].replace("import sys", "import sys\nassert sys.argv[1:] == ['formal-root']")
    tls_path.write_text(tls_script, encoding="utf-8")
    os.chmod(str(tls_path), 0o755)

    if bump_comment:
        trig = dest / "podcast" / "tools" / "post-close-trigger.sh"
        trig.write_text(trig.read_text(encoding="utf-8") + f"\n# {bump_comment}\n", encoding="utf-8")
        os.chmod(str(trig), 0o755)

    if include_old_helper:
        old_rel = "podcast/tools/cd4-old-helper.sh"
        old_p = dest / old_rel
        old_p.write_text("#!/bin/bash\necho v1\n", encoding="utf-8")
        os.chmod(str(old_p), 0o755)
        manifest["files"].append({"path": old_rel, "sha256": _sha256_bytes(old_p.read_bytes())})

    if add_new_helper:
        new_rel = "podcast/tools/cd4-added-helper.mjs"
        new_p = dest / new_rel
        new_p.write_text("export const CD4_ADDED = true\n", encoding="utf-8")
        os.chmod(str(new_p), 0o644)
        manifest["files"].append({"path": new_rel, "sha256": _sha256_bytes(new_p.read_bytes())})

    if localize_runtime_root is not None:
        # Simulate localized drive-candidate-runtime.production.json on repo (post JP-34) for verbatim prepare test
        host = socket.gethostname().split(".")[0]
        c_path = dest / "deploy" / "drive-candidate-runtime.production.json"
        c_doc = json.loads(c_path.read_text(encoding="utf-8"))
        c_doc["host"] = host
        c_doc["identity"] = {"host": host}
        c_doc["podcast_dir"] = str((localize_runtime_root / "podcast").resolve())
        c_path.write_text(json.dumps(c_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    for row in manifest["files"]:
        row["sha256"] = _sha256_bytes((dest / row["path"]).read_bytes())
    raw_json = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) if compact_manifest else json.dumps(manifest, ensure_ascii=False, indent=2)
    (dest / "deploy" / "vm-runtime-manifest.json").write_text(raw_json + "\n", encoding="utf-8")
    os.chmod(str(dest / "deploy" / "vm-runtime-manifest.json"), 0o644)


def _setup_runtime_root(runtime_root: Path, pin_file: Path, marker_file: Path, *, use_override: bool = True) -> tuple[str, dict[str, bytes]]:
    runtime_root.mkdir(parents=True, exist_ok=True)
    host = socket.gethostname().split(".")[0]
    local_cfg = {
        "mode": "production-vm",
        "writerHost": host,
        "workspaceRoot": str(runtime_root / ".tmp" / "workspace"),
        "envFile": str(runtime_root / "unused.env"),
        "enabledLanes": list(cd_release.SUPPORTED_LANES),
        "recordingNotionWriter": "claude-app",
    }
    (runtime_root / ".podcast-local.json").write_text(json.dumps(local_cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.chmod(str(runtime_root / ".podcast-local.json"), 0o600)

    rt_real = runtime_root.resolve()
    node_bin = os.path.realpath(shutil.which("node") or "/usr/local/bin/node")
    host_cfg: dict = {
        "pin_file": str(pin_file),
        "maintenance_marker_file": str(marker_file),
        "node_binary": node_bin,
        "python_binary": sys.executable,
        "skip_launchd_check": True,
    }
    if use_override:
        host_cfg["drive_candidate_runtime_override"] = {
            "host": host,
            "identity": {"host": host},
            "node_binary": node_bin,
            "candidate_root": str(rt_real / "podcast/data/drive-candidates"),
            "received_root": str(rt_real / "podcast/data/drive-received"),
            "state_root": str(rt_real / "podcast/data/drive-discovery"),
            "lock_path": str(rt_real / "podcast/data/drive-receive.lock"),
        }
    (runtime_root / ".cd-host-config.json").write_text(json.dumps(host_cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Use CRLF line endings + actual PODCAST_VM_CONFIG_SHA256 to prove pin updates touch ONLY PODCAST_VM_MANIFEST_SHA256 (m8) and healthcheck verifies config pin (minor 6)
    config_sha = _sha256_bytes((runtime_root / ".podcast-local.json").read_bytes())
    pin_file.write_bytes(
        (
            "OTHER_HOST_KEY=keep-me-untouched\r\n"
            f"PODCAST_VM_CONFIG_SHA256={config_sha}\r\n"
            f"PODCAST_VM_MANIFEST_SHA256={'0' * 64}\r\n"
        ).encode("utf-8")
    )
    os.chmod(str(pin_file), 0o600)

    preserved_files: dict[str, bytes] = {
        "podcast/episode-registry.json": b'{"schema_version":1,"active_episode":"ep79","episodes":{"ep79":{"episode":79}}}\n',
        "podcast/data/shared-research/latest.json": b'{"shared":"latest"}\n',
        "podcast/data/shared-research/publication-authorization.json": b'{"authorized":true}\n',
        "podcast/data/shared-research/publish-receipt.json": b'{"receipt":"r1"}\n',
        "podcast/data/cowork/tracking-universe.snapshot.json": b'{"snapshot":1}\n',
        "podcast/data/challenger-models/wistron-forward-model-20260917.json": b'{"model":"wistron"}\n',
        "podcast/data/vm-runtime/postclose/latest.json": b'{"status":"COMMAND_COMPLETED","episode":"ep79"}\n',
        "podcast/data/author-resume-authorities/ep79.json": b'{"authority":"ok"}\n',
        "podcast/data/lane-health/state.json": b'{"incidents":[]}\n',
        "podcast/data/postrecord-jobs/ep79/status.json": b'{"done":true}\n',
        "podcast/data/app-card-audit/ep79.settled.json": b'{"settled":true}\n',
        "podcast/data/raw/ep79-market.json": b'{"raw":true}\n',
        "podcast/ep79/draft.md": b"# ep79 draft\n",
    }
    for rel, content in preserved_files.items():
        fp = runtime_root / rel
        fp.parent.mkdir(parents=True, exist_ok=True)
        fp.write_bytes(content)
    return host, preserved_files


def _populate_live_root_from_source(source_dir: Path, runtime_root: Path, pin_file: Path, *, render_contract: bool = True) -> None:
    """Populate fake live root (outside release.py, since --sync-live was removed per m4)."""
    host_cfg = cd_release._load_host_config(runtime_root)
    m_raw = (source_dir / "deploy/vm-runtime-manifest.json").read_bytes()
    m_doc = json.loads(m_raw.decode("utf-8"))
    for row in m_doc["files"]:
        rel = row["path"]
        src, dst = source_dir / rel, runtime_root / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(str(src), str(dst))
        os.chmod(str(dst), stat.S_IMODE(src.stat().st_mode))
    ext_src = source_dir / "deploy/runtime-external-inputs.json"
    shutil.copyfile(str(ext_src), str(runtime_root / "deploy/runtime-external-inputs.json"))
    os.chmod(str(runtime_root / "deploy/runtime-external-inputs.json"), 0o644)

    if render_contract and host_cfg.get("drive_candidate_runtime_override"):
        rendered = cd_release._render_drive_contract((source_dir / "deploy/drive-candidate-runtime.production.json").read_bytes(), runtime_root, host_cfg)
        (runtime_root / "deploy/drive-candidate-runtime.production.json").write_bytes(rendered)
        for row in m_doc["files"]:
            row["sha256"] = _sha256_bytes((runtime_root / row["path"]).read_bytes())
        m_raw = (json.dumps(m_doc, ensure_ascii=False, indent=2) + "\n").encode("utf-8")

    (runtime_root / "deploy/vm-runtime-manifest.json").write_bytes(m_raw)
    os.chmod(str(runtime_root / "deploy/vm-runtime-manifest.json"), 0o644)
    pin_bytes, pin_mode, _ = cd_release._prepare_manifest_pin_update(pin_file, _sha256_bytes(m_raw))
    pin_file.write_bytes(pin_bytes)
    os.chmod(str(pin_file), pin_mode)


@contextmanager
def _isolated_cd_puller(base: Path):
    """Install ~/.config/jcv open guards BEFORE importing cd_puller, then stub Telegram and GitHub API."""
    no_tg_env = base / "no-tg.env"
    if no_tg_env.exists() or no_tg_env.is_symlink():
        raise AssertionError(f"no-tg.env must not exist: {no_tg_env}")

    tg_dispatches: list[tuple[dict, str]] = []
    tg_sends: list[tuple] = []
    tg_env_reads: list[str] = []
    opened_paths: list[str] = []

    jcv_cfg_real = os.path.realpath(os.path.expanduser("~/.config/jcv"))
    jcv_cfg_exp = os.path.expanduser("~/.config/jcv")

    def _record_open_path(p_obj: object) -> None:
        if isinstance(p_obj, (str, bytes, os.PathLike)):
            s = os.fsdecode(p_obj)
            opened_paths.append(s)
            real_s = os.path.realpath(os.path.expanduser(s))
            if s.startswith(jcv_cfg_exp) or real_s.startswith(jcv_cfg_real) or "portfolio-runtime.env" in s:
                raise AssertionError(f"forbidden config access during test: {s}")

    orig_builtins_open = builtins.open
    orig_os_open = os.open
    orig_path_open = Path.open

    def _wrapped_open(file, *args, **kwargs):
        _record_open_path(file)
        return orig_builtins_open(file, *args, **kwargs)

    def _wrapped_os_open(path, *args, **kwargs):
        _record_open_path(path)
        return orig_os_open(path, *args, **kwargs)

    def _wrapped_path_open(self_path: Path, *args, **kwargs):
        _record_open_path(self_path)
        return orig_path_open(self_path, *args, **kwargs)

    builtins.open = _wrapped_open
    os.open = _wrapped_os_open
    Path.open = _wrapped_path_open
    cd_puller = None
    orig_dispatch = orig_send = orig_read_env = orig_fetch_checks = None
    try:
        puller_spec = importlib.util.spec_from_file_location("cd_puller_isolated", JCV_OPS_PULLER)
        cd_puller = importlib.util.module_from_spec(puller_spec)
        puller_spec.loader.exec_module(cd_puller)

        orig_dispatch = cd_puller.dispatch_telegram
        orig_send = cd_puller.send_telegram
        orig_read_env = cd_puller.read_telegram_env
        orig_fetch_checks = cd_puller.fetch_check_runs

        def _fake_dispatch(tg_cfg: dict, text: str) -> tuple[bool, str]:
            tg_dispatches.append((dict(tg_cfg), text))
            return True, "stubbed"

        def _forbidden_send(*args, **kwargs) -> dict:
            tg_sends.append(args)
            raise AssertionError("send_telegram must never be called in tests")

        def _fake_read_env(env_file: str | Path) -> dict:
            tg_env_reads.append(str(env_file))
            return {
                "status": "missing",
                "enabled": False,
                "token": "",
                "chat_id": "",
                "missing_keys": ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "TELEGRAM_ALERT_ENABLED"],
            }

        def _fake_fetch_checks(api_base: str, repo: str, sha: str, **kwargs) -> dict:
            return {
                "not_modified": False,
                "etag": None,
                "api_calls": 0,
                "check_runs": [
                    {"id": 1, "name": "fast", "status": "completed", "conclusion": "success"},
                    {"id": 2, "name": "tests-rest (1)", "status": "completed", "conclusion": "success"},
                    {"id": 3, "name": "tests-rest (2)", "status": "completed", "conclusion": "success"},
                    {"id": 4, "name": "tests-local", "status": "completed", "conclusion": "success"},
                    {"id": 5, "name": "app-python313", "status": "completed", "conclusion": "success"},
                ],
            }

        cd_puller.dispatch_telegram = _fake_dispatch
        cd_puller.send_telegram = _forbidden_send
        cd_puller.read_telegram_env = _fake_read_env
        cd_puller.fetch_check_runs = _fake_fetch_checks
        yield {
            "mod": cd_puller,
            "no_tg_env": no_tg_env,
            "tg_dispatches": tg_dispatches,
            "tg_sends": tg_sends,
            "tg_env_reads": tg_env_reads,
            "opened_paths": opened_paths,
        }
    finally:
        if cd_puller is not None and orig_dispatch is not None:
            cd_puller.dispatch_telegram = orig_dispatch
            cd_puller.send_telegram = orig_send
            cd_puller.read_telegram_env = orig_read_env
            cd_puller.fetch_check_runs = orig_fetch_checks
        builtins.open = orig_builtins_open
        os.open = orig_os_open
        Path.open = orig_path_open


class PodcastCdTest(unittest.TestCase):
    def test_contract_and_blackout_using_vendored_puller(self) -> None:
        contract = json.loads(CD_JSON.read_text(encoding="utf-8"))
        self.assertEqual(contract["schema"], "jcv.cd-contract/v1")
        self.assertEqual(contract["repo"], "qw2811569/jcv-podcast")
        self.assertEqual(contract["release_branch"], "release/p3-drive-flow-v3")
        self.assertEqual(contract["required_checks"], ["fast", "tests-rest (1)", "tests-rest (2)", "tests-local", "app-python313"])
        expected_gates = [
            "deploy/cd.json",
            "deploy/cd/release.py",
            "deploy/cd/manual/**",
            "**/*.plist",
            ".host-runtime/**",
            "deploy/runtime-external-inputs.json",
            "deploy/drive-candidate-runtime.production.json",
            "package-lock.json",
        ]
        self.assertEqual(contract["manual_gate_paths"], expected_gates)

        gates = list(contract["manual_gate_paths"])
        for non_gate in (
            "podcast/tools/run-drive-receive-tick.py",
            "deploy/vm-runtime-manifest.json",
            "podcast/tools/cowork-brief.schema.json",
            "podcast/tools/vendor/cowork-brief-validator.mjs",
            "scripts/ci/ci_scope.py",
            ".github/workflows/podcast-ci.yml",
            "deploy/cd/DEPLOY.md",
            "deploy/cd/replay-result.json",
            "package.json",
            "deploy/systemd-user/jcv-podcast-drive-feed.service",
        ):
            self.assertFalse(any(_vendored_match_path_pattern(non_gate, pat) for pat in gates), non_gate)
        for gated in (
            "deploy/cd.json",
            "deploy/cd/release.py",
            "deploy/cd/manual/migration.md",
            "deploy/launchd/local.jcv.podcast.new.plist",
            "local.jcv.podcast.root.plist",
            ".host-runtime/bin/jcv-podcast-lane.sh",
            "deploy/runtime-external-inputs.json",
            "deploy/drive-candidate-runtime.production.json",
            "package-lock.json",
        ):
            self.assertTrue(any(_vendored_match_path_pattern(gated, pat) for pat in gates), gated)

        comp = contract["components"][0]
        self.assertTrue(comp["maintenance_marker"])
        self.assertNotIn("lock_files", comp)
        self.assertEqual(comp["budget_sec"], 1200)
        self.assertIn("replay_gate.py", " ".join(comp["prepare_release"][0]))
        self.assertLess(cd_release.DEFAULT_HEALTHCHECK_TIMEOUT_SEC, 60.0)
        self.assertIn("--prev-sha={prev_sha}", comp["activate"][0])
        rb_cmd = comp["rollback"][0]
        self.assertIn("--lock-wait-sec", rb_cmd)
        self.assertEqual(rb_cmd[rb_cmd.index("--lock-wait-sec") + 1], "120")

        # Verify release.py has no --sync-live, no --allow-existing-link, no test kill hook, and uses os.link (m3, m4, m8)
        release_src = RELEASE_PY.read_text(encoding="utf-8")
        self.assertNotIn("--sync-live", release_src)
        self.assertNotIn("--allow-existing-link", release_src)
        self.assertNotIn("PODCAST_CD_TEST_KILL_AFTER_STEP", release_src)
        self.assertIn("os.link(", release_src)
        self.assertLess(len(release_src.splitlines()), 1600)
        cd_release._validate_python_syntax(REPO_ROOT / "podcast/tools/run-drive-receive-tick.py", "repo run-drive-receive-tick.py")
        _, manifest_map = cd_release._load_vm_manifest(REPO_ROOT, check_hashes=False)
        cd_release._assert_manifest_boundary(manifest_map, cd_release._load_external_inputs(REPO_ROOT))
        self.assertFalse((REPO_ROOT / "deploy" / "cd" / "jcv-podcast-lane.sh").exists())

        windows = contract["blackout_windows"]
        cases = [
            ("tue_open_1815", datetime(2026, 12, 15, 18, 15, tzinfo=TAIPEI_TZ), False, True),
            ("tue_postclose_2", datetime(2026, 12, 15, 20, 30, tzinfo=TAIPEI_TZ), False, True),
            ("thu_1759_ok", datetime(2026, 12, 17, 17, 59, tzinfo=TAIPEI_TZ), True, False),
            ("thu_1800_budget", datetime(2026, 12, 17, 18, 0, tzinfo=TAIPEI_TZ), False, False),
            ("thu_1819_budget", datetime(2026, 12, 17, 18, 19, tzinfo=TAIPEI_TZ), False, False),
            ("thu_1820_blk", datetime(2026, 12, 17, 18, 20, tzinfo=TAIPEI_TZ), False, True),
            ("thu_preflight", datetime(2026, 12, 17, 20, 0, tzinfo=TAIPEI_TZ), False, True),
            ("thu_daytime", datetime(2026, 12, 17, 10, 15, tzinfo=TAIPEI_TZ), True, False),
            ("wed_1335_blk", datetime(2026, 12, 16, 13, 35, tzinfo=TAIPEI_TZ), False, True),
            ("wed_drive_feed", datetime(2026, 12, 16, 15, 35, tzinfo=TAIPEI_TZ), False, True),
            ("wed_2059_blk", datetime(2026, 12, 16, 20, 59, tzinfo=TAIPEI_TZ), False, True),
            ("wed_2100_ok", datetime(2026, 12, 16, 21, 0, tzinfo=TAIPEI_TZ), True, False),
            ("wed_preflight_am", datetime(2026, 12, 16, 9, 30, tzinfo=TAIPEI_TZ), False, True),
            ("fri_preflight_noon", datetime(2026, 12, 18, 12, 30, tzinfo=TAIPEI_TZ), False, True),
            ("fri_1335_blk", datetime(2026, 12, 18, 13, 35, tzinfo=TAIPEI_TZ), False, True),
            ("fri_2100_blk", datetime(2026, 12, 18, 21, 0, tzinfo=TAIPEI_TZ), False, True),
            ("fri_2259_blk", datetime(2026, 12, 18, 22, 59, tzinfo=TAIPEI_TZ), False, True),
            ("fri_2300_nightly", datetime(2026, 12, 18, 23, 0, tzinfo=TAIPEI_TZ), False, True),
            ("sat_0019_blk", datetime(2026, 12, 19, 0, 19, tzinfo=TAIPEI_TZ), False, True),
            ("sat_0020_ok", datetime(2026, 12, 19, 0, 20, tzinfo=TAIPEI_TZ), True, False),
            ("sat_0159_ok", datetime(2026, 12, 19, 1, 59, tzinfo=TAIPEI_TZ), True, False),
            ("sat_0200_ok", datetime(2026, 12, 19, 2, 0, tzinfo=TAIPEI_TZ), True, False),
            ("nye_2159_ok", datetime(2026, 12, 31, 21, 59, tzinfo=TAIPEI_TZ), True, False),
            ("nye_2200_budget", datetime(2026, 12, 31, 22, 0, tzinfo=TAIPEI_TZ), False, False),
            ("nye_2220_blk", datetime(2026, 12, 31, 22, 20, tzinfo=TAIPEI_TZ), False, True),
            ("nye_2359_blk", datetime(2026, 12, 31, 23, 59, tzinfo=TAIPEI_TZ), False, True),
            ("nyd_0000_blk", datetime(2027, 1, 1, 0, 0, tzinfo=TAIPEI_TZ), False, True),
            ("nyd_0019_blk", datetime(2027, 1, 1, 0, 19, tzinfo=TAIPEI_TZ), False, True),
            ("nyd_0020_ok", datetime(2027, 1, 1, 0, 20, tzinfo=TAIPEI_TZ), True, False),
            ("sun_daytime", datetime(2026, 12, 20, 14, 15, tzinfo=TAIPEI_TZ), True, False),
        ]
        for label, dt, expected_allowed, expected_in_blk in cases:
            dt_utc = dt.astimezone(timezone.utc)
            v_res = _vendored_evaluate_blackout(dt_utc, windows, comp["budget_sec"])
            self.assertEqual(v_res["allowed"], expected_allowed, f"{label}: {v_res}")
            self.assertEqual(v_res["in_blackout"], expected_in_blk, f"{label}: {v_res}")

    def test_real_cd_puller_blackout_and_gate_matcher_parity(self) -> None:
        if not JCV_OPS_PULLER.is_file():
            self.skipTest(f"real jcv-ops cd_puller not present: {JCV_OPS_PULLER}")
        contract = json.loads(CD_JSON.read_text(encoding="utf-8"))
        gates = list(contract["manual_gate_paths"])
        windows = contract["blackout_windows"]
        budget_sec = contract["components"][0]["budget_sec"]

        tmp_root = REPO_ROOT / ".tmp"
        tmp_root.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="cd-puller-parity-", dir=str(tmp_root)) as tmp:
            with _isolated_cd_puller(Path(tmp)) as iso:
                cd_puller = iso["mod"]
                for sample in (
                    "podcast/tools/run-drive-receive-tick.py",
                    "deploy/vm-runtime-manifest.json",
                    "podcast/tools/cowork-brief.schema.json",
                    "podcast/tools/vendor/cowork-brief-validator.mjs",
                    "deploy/cd/manual/migration.md",
                    "deploy/cd/replay-result.json",
                    "deploy/launchd/local.jcv.podcast.new.plist",
                    "local.jcv.podcast.root.plist",
                    ".host-runtime/bin/jcv-podcast-lane.sh",
                    "package-lock.json",
                    "deploy/cd/release.py",
                    "scripts/ci/ci_scope.py",
                    "deploy/systemd-user/jcv-podcast-drive-feed.service",
                ):
                    for pat in gates:
                        self.assertEqual(_vendored_match_path_pattern(sample, pat), cd_puller.match_path_pattern(sample, pat), f"{sample} vs {pat}")

                for label, dt in (
                    ("thu_1819", datetime(2026, 12, 17, 18, 19, tzinfo=TAIPEI_TZ)),
                    ("thu_1820", datetime(2026, 12, 17, 18, 20, tzinfo=TAIPEI_TZ)),
                    ("fri_2259", datetime(2026, 12, 18, 22, 59, tzinfo=TAIPEI_TZ)),
                    ("sat_0159", datetime(2026, 12, 19, 1, 59, tzinfo=TAIPEI_TZ)),
                    ("nye_2359", datetime(2026, 12, 31, 23, 59, tzinfo=TAIPEI_TZ)),
                    ("nyd_0020", datetime(2027, 1, 1, 0, 20, tzinfo=TAIPEI_TZ)),
                    ("thu_daytime", datetime(2026, 12, 17, 10, 15, tzinfo=TAIPEI_TZ)),
                ):
                    dt_utc = dt.astimezone(timezone.utc)
                    self.assertEqual(
                        _vendored_evaluate_blackout(dt_utc, windows, budget_sec),
                        cd_puller.evaluate_blackout(dt_utc, windows, budget_sec),
                        f"parity mismatch at {label}",
                    )
                self.assertEqual(iso["tg_sends"], [])
                self.assertEqual(iso["tg_dispatches"], [])

    def test_option1_lifecycle_brief_write_corrupt_ext_inputs_and_crlf_pin(self) -> None:
        sha1, sha2 = "a" * 40, "b" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-opt1-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            _build_source_tree(src1, include_old_helper=True)
            _build_source_tree(src2, bump_comment="v2 release", add_new_helper=True)
            _, preserved_files = _setup_runtime_root(rt, pin_file, marker_file)

            with self.assertRaises(cd_release.ReleaseError) as ctx_unmig:
                cd_release.cmd_preflight(src1, rt, require_migrated=True)
            self.assertEqual(ctx_unmig.exception.code, "UNMIGRATED_RUNTIME_ROOT")

            _populate_live_root_from_source(src1, rt, pin_file)
            boot = cd_release.cmd_bootstrap_baseline(src1, rt, sha1)
            self.assertTrue(boot["ok"])
            expected_cfg_sha = _sha256_bytes((rt / ".podcast-local.json").read_bytes())
            pin_bytes_v1 = pin_file.read_bytes()
            self.assertIn(b"OTHER_HOST_KEY=keep-me-untouched\r\n", pin_bytes_v1)
            self.assertIn(f"PODCAST_VM_CONFIG_SHA256={expected_cfg_sha}\r\n".encode("ascii"), pin_bytes_v1)

            for rel, content in preserved_files.items():
                fp = rt / rel
                self.assertFalse(fp.is_symlink())
                self.assertEqual(fp.read_bytes(), content)

            rel2 = rt / "releases" / sha2
            cd_release.cmd_prepare(src2, rt, rel2, sha2)
            act2 = cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            self.assertTrue(act2["ok"])
            self.assertIn("podcast/tools/cd4-added-helper.mjs", act2["added_files"])
            self.assertIn("podcast/tools/cd4-old-helper.sh", act2["removed_files"])
            self.assertFalse(marker_file.exists())
            self.assertIn(b"OTHER_HOST_KEY=keep-me-untouched\r\n", pin_file.read_bytes())
            self.assertIn(f"PODCAST_VM_CONFIG_SHA256={expected_cfg_sha}\r\n".encode("ascii"), pin_file.read_bytes())
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha2, rt / "current")["ok"])

            # Real build-cowork-brief.mjs writeCoworkBrief execution on fake runtime's ep79
            node_bin = shutil.which("node")
            brief_script = (
                "import { writeCoworkBrief } from './podcast/tools/build-cowork-brief.mjs';"
                f"console.log(JSON.stringify(writeCoworkBrief({{ podcastDir: {str((rt / 'podcast').resolve())!r}, brief: {{ episode: 'ep79', episode_number: 79, slot_type: 'fri', phase: 'writing', air_date: '2026-12-18', schema_version: 1, cd4_probe: true }} }})));"
            )
            bp = subprocess.run([node_bin, "--input-type=module", "-e", brief_script], cwd=str(rt.resolve()), capture_output=True, text=True, check=False)
            self.assertEqual(bp.returncode, 0, bp.stderr)
            brief_out = rt / "podcast/ep79/cowork/brief.writing.json"
            self.assertTrue(brief_out.is_file() and not brief_out.is_symlink())
            brief_bytes = brief_out.read_bytes()

            # m13 + M3: corrupt v2 manifest, live script, AND live runtime-external-inputs.json -> journal-only rollback recovers cleanly!
            (rel2 / "deploy/vm-runtime-manifest.json").write_text("{corrupt", encoding="utf-8")
            (rt / "podcast/tools/post-close-trigger.sh").write_bytes(b"corrupt\n")
            (rt / "deploy/runtime-external-inputs.json").write_text("{corrupt", encoding="utf-8")

            rel1 = rt / "releases" / sha1
            rb = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(rb["status"], "ROLLED_BACK")
            self.assertFalse((rt / "podcast/tools/cd4-added-helper.mjs").exists())
            self.assertEqual(stat.S_IMODE((rt / "podcast/tools/cd4-old-helper.sh").stat().st_mode), 0o755)
            self.assertEqual(pin_file.read_bytes(), pin_bytes_v1)
            self.assertEqual(brief_out.read_bytes(), brief_bytes)
            for rel, content in preserved_files.items():
                self.assertEqual((rt / rel).read_bytes(), content)
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

            # Idempotent re-rollback returns NOTHING_TO_ROLL_BACK
            rb2 = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(rb2["status"], "NOTHING_TO_ROLL_BACK")

            # Corrupt journal halts safely and keeps marker up
            (rt / ".cd-journal/latest.json").write_text("{corrupt", encoding="utf-8")
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"keep-me\n")
            with self.assertRaises(cd_release.ReleaseError) as ctx_cj:
                cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(ctx_cj.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists())

    def test_real_sigkill_at_all_nine_points_via_test_wrapper(self) -> None:
        """m4 + m5: Real SIGKILL (-9) from test-side wrapper (no test hook in release.py) at 9 points."""
        sha1 = "a" * 40
        kill_wrapper = (
            "import importlib.util, os, signal, sys\n"
            "from pathlib import Path\n"
            "spec = importlib.util.spec_from_file_location('cd_release', sys.argv[1])\n"
            "r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)\n"
            "rt, target, link, prev_sha, point = Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4]), sys.argv[5], sys.argv[6]\n"
            "orig_json, orig_bytes = r._atomic_write_json, r._atomic_write_bytes\n"
            "orig_acq, orig_rel = r._acquire_maintenance_marker, r._release_owned_maintenance_marker\n"
            "seen = {'projecting': False, 'live_writes': 0}\n"
            "def die(): os.kill(os.getpid(), signal.SIGKILL)\n"
            "def w_acq(*a, **kw):\n"
            "    if point == 'after_preparing': die()\n"
            "    return orig_acq(*a, **kw)\n"
            "def w_rel(*a, **kw):\n"
            "    if point == 'after_completed_before_marker_clear': die()\n"
            "    return orig_rel(*a, **kw)\n"
            "def w_bytes(path, data, mode):\n"
            "    res = orig_bytes(path, data, mode)\n"
            "    if point == 'mid_code_partial' and seen['projecting'] and path.name == 'cd4-added-helper.mjs' and path.is_relative_to(rt) and '.cd-journal' not in path.parts:\n"
            "        die()\n"
            "    return res\n"
            "def w_json(path, data, mode=0o600):\n"
            "    res = orig_json(path, data, mode)\n"
            "    if isinstance(data, dict) and data.get('schema') == 'jcv.cd-journal/v1':\n"
            "        st = data.get('state')\n"
            "        if st == 'CODE_PROJECTING': seen['projecting'] = True\n"
            "        mapping = {'after_marker_set': 'MARKER_SET', 'after_backup_done': 'BACKUP_DONE',\n"
            "                   'after_code_projected': 'CODE_PROJECTED', 'after_manifest_updated': 'MANIFEST_UPDATED',\n"
            "                   'after_pin_updated': 'PIN_UPDATED', 'after_current_switched': 'CURRENT_SWITCHED'}\n"
            "        if mapping.get(point) == st: die()\n"
            "    return res\n"
            "r._acquire_maintenance_marker, r._release_owned_maintenance_marker = w_acq, w_rel\n"
            "r._atomic_write_bytes, r._atomic_write_json = w_bytes, w_json\n"
            "r.cmd_activate(rt, target, link, prev_sha=prev_sha)\n"
        )
        points = (
            ("after_preparing", False, False),
            ("after_marker_set", True, False),
            ("after_backup_done", True, False),
            ("mid_code_partial", True, True),
            ("after_code_projected", True, True),
            ("after_manifest_updated", True, True),
            ("after_pin_updated", True, True),
            ("after_current_switched", True, True),
            ("after_completed_before_marker_clear", True, True),
        )
        with tempfile.TemporaryDirectory(prefix="p3-cd-kill-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            _build_source_tree(src1, include_old_helper=True)
            _build_source_tree(src2, bump_comment="v2", add_new_helper=True)
            _, preserved_files = _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            cd_release.cmd_bootstrap_baseline(src1, rt, sha1)
            pin_bytes_v1 = pin_file.read_bytes()
            orig_v1_trig = (rt / "podcast/tools/post-close-trigger.sh").read_bytes()
            orig_v1_manifest = (rt / "deploy/vm-runtime-manifest.json").read_bytes()
            rel1 = rt / "releases" / sha1

            for idx, (point, expect_marker, expect_mutated) in enumerate(points):
                sha2 = f"{idx}{'2' * 39}"
                rel2 = rt / "releases" / sha2
                cd_release.cmd_prepare(src2, rt, rel2, sha2)

                proc = subprocess.run(
                    [sys.executable, "-c", kill_wrapper, str(RELEASE_PY), str(rt), str(rel2), str(rt / "current"), sha1, point],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(proc.returncode, -signal.SIGKILL, f"expected SIGKILL at {point}, rc={proc.returncode}, err={proc.stderr}")
                self.assertEqual(marker_file.is_file(), expect_marker, f"marker state mismatch at {point}")

                if point == "mid_code_partial":
                    # Minor 8: genuinely mixed tree (v2 new helper written while v1 script & manifest still live)
                    self.assertTrue((rt / "podcast/tools/cd4-added-helper.mjs").is_file())
                    self.assertEqual((rt / "podcast/tools/post-close-trigger.sh").read_bytes(), orig_v1_trig)
                    self.assertEqual((rt / "deploy/vm-runtime-manifest.json").read_bytes(), orig_v1_manifest)

                if expect_mutated:
                    (rel2 / "deploy/vm-runtime-manifest.json").write_text("{corrupt", encoding="utf-8")

                rb_proc = subprocess.run(
                    [sys.executable, str(RELEASE_PY), "rollback", "--runtime-root", str(rt), "--target", str(rel1), "--link", str(rt / "current")],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(rb_proc.returncode, 0, f"rollback failed after {point}: {rb_proc.stderr}")
                rb_out = json.loads(rb_proc.stdout)
                self.assertEqual(rb_out["status"], "ROLLED_BACK" if expect_mutated else "NOTHING_TO_ROLL_BACK", point)
                self.assertFalse(marker_file.exists())
                self.assertEqual((rt / "current").resolve(), rel1.resolve())
                self.assertEqual(pin_file.read_bytes(), pin_bytes_v1)
                self.assertEqual(stat.S_IMODE((rt / "podcast/tools/cd4-old-helper.sh").stat().st_mode), 0o755)
                self.assertFalse((rt / "podcast/tools/cd4-added-helper.mjs").exists())
                for rel, content in preserved_files.items():
                    self.assertEqual((rt / rel).read_bytes(), content)
                self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

    def _snapshot_tree(self, runtime_root: Path, pin_file: Path) -> dict:
        files: dict[str, tuple[bytes, int]] = {}
        for root_str, dirs, fnames in os.walk(str(runtime_root), followlinks=False):
            rp = Path(root_str)
            dirs[:] = [d for d in dirs if d not in (".cd-journal", "releases")]
            for fn in fnames:
                fp = rp / fn
                if fp.is_symlink() or fp.name == ".qop28-maintenance":
                    continue
                files[fp.relative_to(runtime_root).as_posix()] = (fp.read_bytes(), stat.S_IMODE(fp.stat().st_mode))
        link = runtime_root / "current"
        return {
            "files": files,
            "link": os.readlink(str(link)) if link.is_symlink() else None,
            "pin": (pin_file.read_bytes(), stat.S_IMODE(pin_file.stat().st_mode)),
        }

    def test_rejections_byte_parity_m1_marker_retention_and_m2_journal_guards(self) -> None:
        sha1, sha2, sha3 = "a" * 40, "b" * 40, "c" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-guards-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            _build_source_tree(src1)
            _build_source_tree(src2, bump_comment="v2", add_new_helper=True)
            _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            cd_release.cmd_bootstrap_baseline(src1, rt, sha1)
            rel1, rel2, rel3 = rt / "releases" / sha1, rt / "releases" / sha2, rt / "releases" / sha3
            cd_release.cmd_prepare(src2, rt, rel2, sha2)

            # 1. m6: Lane busy rejection -> rollback returns NOTHING_TO_ROLL_BACK, full tree byte+mode unchanged
            snap0 = self._snapshot_tree(rt, pin_file)
            with self.assertRaises(cd_release.ReleaseError) as ctx_lane:
                cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1, launchd_probe=lambda: ["local.jcv.podcast.postclose"])
            self.assertEqual(ctx_lane.exception.code, "LANES_STILL_RUNNING")
            self.assertFalse(marker_file.exists())
            self.assertEqual(cd_release.cmd_rollback(rt, rel1, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
            self.assertFalse(marker_file.exists())
            self.assertEqual(self._snapshot_tree(rt, pin_file), snap0)

            # 2. m6: Lock busy rejection -> rollback returns NOTHING_TO_ROLL_BACK, full tree byte+mode unchanged
            prod_lock = rt / "podcast/.tmp/post-close/producer.lock"
            prod_lock.parent.mkdir(parents=True, exist_ok=True)
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                with self.assertRaises(cd_release.ReleaseError) as ctx_lock:
                    cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
                self.assertEqual(ctx_lock.exception.code, "RUNTIME_LOCK_BUSY")
                self.assertFalse(marker_file.exists())
                self.assertEqual(cd_release.cmd_rollback(rt, rel1, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
                self.assertEqual(self._snapshot_tree(rt, pin_file), snap0)
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)

            # 3. M1 + m6 + m7: Content drift, mode drift, & runtime-external-inputs.json drift -> rollback MUST NOT overwrite!
            live_trig = rt / "podcast/tools/post-close-trigger.sh"
            orig_trig = live_trig.read_bytes()
            live_trig.write_bytes(orig_trig + b"\n# live drift\n")
            snap_drift = self._snapshot_tree(rt, pin_file)
            with self.assertRaises(cd_release.ReleaseError) as ctx_d:
                cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            self.assertEqual(ctx_d.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            self.assertFalse(marker_file.exists())
            self.assertEqual(cd_release.cmd_rollback(rt, rel1, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
            self.assertEqual(self._snapshot_tree(rt, pin_file), snap_drift)
            live_trig.write_bytes(orig_trig)

            os.chmod(str(live_trig), 0o644)
            with self.assertRaises(cd_release.ReleaseError) as ctx_mode:
                cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
            self.assertEqual(ctx_mode.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            os.chmod(str(live_trig), 0o755)

            live_ext = rt / "deploy/runtime-external-inputs.json"
            orig_ext = live_ext.read_bytes()
            live_ext.write_bytes(orig_ext + b" ")
            with self.assertRaises(cd_release.ReleaseError) as ctx_ext_d:
                cd_release.cmd_preflight(src2, rt, prev_sha=sha1)
            self.assertEqual(ctx_ext_d.exception.code, "LIVE_RUNTIME_DRIFT_DETECTED")
            live_ext.write_bytes(orig_ext)

            # 4. m1: After v1->v2 COMPLETED, early reject of v3 (marker present / config mismatch) -> rollback(v2) returns NOTHING_TO_ROLL_BACK
            cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            cd_release.cmd_prepare(src2, rt, rel3, sha3)
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"operator-hold\n")
            with self.assertRaises(cd_release.ReleaseError) as ctx_early_op:
                cd_release.cmd_activate(rt, rel3, rt / "current", prev_sha=sha2)
            self.assertEqual(ctx_early_op.exception.code, "MAINTENANCE_MARKER_ALREADY_PRESENT")
            self.assertEqual(marker_file.read_bytes(), b"operator-hold\n")
            self.assertEqual(cd_release.cmd_rollback(rt, rel2, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
            self.assertEqual(marker_file.read_bytes(), b"operator-hold\n")
            marker_file.unlink()

            # Early RELEASE_PIN_MISMATCH after COMPLETED v1->v2 also yields NOTHING_TO_ROLL_BACK (not JOURNAL_TARGET_MISMATCH)
            # Re-activate cleanly into rel3 to test config mismatch after COMPLETED
            cd_release.cmd_activate(rt, rel3, rt / "current", prev_sha=sha2)
            rel_bad_cfg = rt / "releases" / ("d" * 40)
            cd_release.cmd_prepare(src2, rt, rel_bad_cfg, "d" * 40)
            orig_local_cfg = (rt / ".podcast-local.json").read_bytes()
            (rt / ".podcast-local.json").write_bytes(orig_local_cfg.replace(b'"production-vm"', b'"production-vm" '))
            with self.assertRaises(cd_release.ReleaseError) as ctx_pin_early:
                cd_release.cmd_activate(rt, rel_bad_cfg, rt / "current", prev_sha=sha3)
            self.assertEqual(ctx_pin_early.exception.code, "RELEASE_PIN_MISMATCH")
            self.assertEqual(cd_release.cmd_rollback(rt, rel3, rt / "current")["status"], "NOTHING_TO_ROLL_BACK")
            (rt / ".podcast-local.json").write_bytes(orig_local_cfg)

            # 5. M1 (3 paths): Activate rel3 -> rel4 so latest.json is COMPLETED from_sha=sha3
            sha4 = "e" * 40
            rel4 = rt / "releases" / sha4
            cd_release.cmd_prepare(src1, rt, rel4, sha4)
            cd_release.cmd_activate(rt, rel4, rt / "current", prev_sha=sha3)

            # Path A1: COMPLETED + busy lock -> clears fresh marker
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                with self.assertRaises(cd_release.ReleaseError) as ctx_rb_busy:
                    cd_release.cmd_rollback(rt, rel3, rt / "current", lock_wait_sec=0.0)
                self.assertEqual(ctx_rb_busy.exception.code, "RUNTIME_LOCK_BUSY")
                self.assertFalse(marker_file.exists())
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)

            latest_doc = json.loads((rt / ".cd-journal/latest.json").read_text(encoding="utf-8"))
            tx_dir = rt / ".cd-journal" / f"tx-{latest_doc['tx_id']}"
            j_path = tx_dir / "journal.json"
            j_saved = j_path.read_bytes()
            j_obj = json.loads(j_saved.decode("utf-8"))

            # Path C: non-COMPLETED mutated journal (FAILED) with missing marker + busy lock -> MUST KEEP marker!
            j_obj["state"] = "FAILED"
            j_path.write_text(json.dumps(j_obj, indent=2), encoding="utf-8")
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                with self.assertRaises(cd_release.ReleaseError) as ctx_fail_lock:
                    cd_release.cmd_rollback(rt, rel3, rt / "current", lock_wait_sec=0.0)
                self.assertEqual(ctx_fail_lock.exception.code, "RUNTIME_LOCK_BUSY")
                self.assertTrue(marker_file.exists(), "M1: FAILED state must keep freshly placed marker on lock busy!")
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)
            marker_file.unlink()
            j_path.write_bytes(j_saved)

            # Path A2: COMPLETED + BACKUP_CORRUPT -> MUST KEEP freshly placed marker!
            bk_file = tx_dir / "backups" / j_obj["replaced_files"][0]["backup_file"]
            bk_saved = bk_file.read_bytes()
            bk_file.write_bytes(b"corrupted-backup")
            with self.assertRaises(cd_release.ReleaseError) as ctx_bk:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_bk.exception.code, "BACKUP_CORRUPT")
            self.assertTrue(marker_file.exists(), "M1: BACKUP_CORRUPT must keep marker!")
            marker_file.unlink()
            bk_file.write_bytes(bk_saved)

            # Path A3: COMPLETED + missing manifest_backup -> CORRUPT_JOURNAL and MUST KEEP marker!
            j_no_m = dict(j_obj)
            j_no_m["manifest_backup"] = None
            j_path.write_text(json.dumps(j_no_m, indent=2), encoding="utf-8")
            with self.assertRaises(cd_release.ReleaseError) as ctx_nm:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_nm.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists(), "M1: missing manifest_backup must keep marker!")
            marker_file.unlink()
            j_path.write_bytes(j_saved)

            # Path B: COMPLETED + no marker + corrupt latest.json -> MUST place marker before raising CORRUPT_JOURNAL!
            latest_saved = (rt / ".cd-journal/latest.json").read_bytes()
            (rt / ".cd-journal/latest.json").write_text("{corrupt", encoding="utf-8")
            self.assertFalse(marker_file.exists())
            with self.assertRaises(cd_release.ReleaseError) as ctx_cl:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_cl.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists(), "M1: corrupt latest.json must place maintenance marker before raising!")
            marker_file.unlink()
            (rt / ".cd-journal/latest.json").write_bytes(latest_saved)

            # 6. m2: Contradictory state+mutated and marker/journal mismatch raise CORRUPT_JOURNAL & keep marker
            j_bad_combo = dict(j_obj)
            j_bad_combo["state"] = "CODE_PROJECTED"
            j_bad_combo["mutated"] = False
            j_path.write_text(json.dumps(j_bad_combo, indent=2), encoding="utf-8")
            with self.assertRaises(cd_release.ReleaseError) as ctx_combo:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_combo.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists())
            marker_file.unlink()
            j_path.write_bytes(j_saved)

            # Mutated journal + CD-owned marker with mismatched tx_id -> CORRUPT_JOURNAL & keeps marker
            cd_release._acquire_maintenance_marker(marker_file, "other-tx", "activate", sha4)
            marker_before = marker_file.read_bytes()
            with self.assertRaises(cd_release.ReleaseError) as ctx_mut_txm:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_mut_txm.exception.code, "CORRUPT_JOURNAL")
            self.assertEqual(marker_file.read_bytes(), marker_before)
            marker_file.unlink()

            # Complete rollback rel4 -> rel3, then test missing latest.json with CD-owned marker & mismatched tx_id marker
            self.assertEqual(cd_release.cmd_rollback(rt, rel3, rt / "current")["status"], "ROLLED_BACK")
            latest_path = rt / ".cd-journal/latest.json"
            latest_bytes = latest_path.read_bytes()
            latest_path.unlink()
            cd_release._acquire_maintenance_marker(marker_file, "ghost-tx", "activate", sha4)
            with self.assertRaises(cd_release.ReleaseError) as ctx_orphan:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_orphan.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists())
            marker_file.unlink()
            latest_path.write_bytes(latest_bytes)

            # Marker tx_id != journal tx_id when journal is pre-mutation/rolled-back
            cd_release._acquire_maintenance_marker(marker_file, "other-tx", "activate", sha4)
            with self.assertRaises(cd_release.ReleaseError) as ctx_txm:
                cd_release.cmd_rollback(rt, rel3, rt / "current")
            self.assertEqual(ctx_txm.exception.code, "CORRUPT_JOURNAL")
            self.assertTrue(marker_file.exists())
            marker_file.unlink()

            # 7. M3 fail-closed launchd check & SKIP_LAUNCHD_FORBIDDEN on prod root
            with self.assertRaises(cd_release.ReleaseError) as ctx_skip:
                cd_release._running_podcast_lanes(Path(cd_release.PROD_RUNTIME_ROOT), {"skip_launchd_check": True})
            self.assertEqual(ctx_skip.exception.code, "SKIP_LAUNCHD_FORBIDDEN")

            real_sub_run = cd_release.subprocess.run
            try:
                cd_release.subprocess.run = lambda *a, **kw: (_ for _ in ()).throw(subprocess.TimeoutExpired("launchctl", 3))
                self.assertEqual(len(cd_release._running_podcast_lanes(rt, {})), len(cd_release.LAUNCHD_LANE_JOBS))

                class _FakeProc:
                    def __init__(self, rc: int, stdout: str) -> None:
                        self.returncode, self.stdout = rc, stdout

                cd_release.subprocess.run = lambda *a, **kw: _FakeProc(0, "state = running\n")
                self.assertEqual(cd_release._running_podcast_lanes(rt, {}), list(cd_release.LAUNCHD_LANE_JOBS))

                cd_release.subprocess.run = lambda *a, **kw: _FakeProc(0, "state = not running\n")
                self.assertEqual(cd_release._running_podcast_lanes(rt, {}), [])
            finally:
                cd_release.subprocess.run = real_sub_run

    def test_register_only_bootstrap_verbatim_manifest_and_failure_cleanup(self) -> None:
        sha1, sha_fail = "1" * 40, "e" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-reg-") as tmp:
            base = Path(tmp)
            src_ok, src_fail, rt = base / "src_ok", base / "src_fail", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            # Compact un-indented manifest copied verbatim into live root (m14)
            _build_source_tree(src_ok, compact_manifest=True, localize_runtime_root=rt)
            _build_source_tree(src_fail, fail_tick=True)
            _setup_runtime_root(rt, pin_file, marker_file, use_override=False)

            # First test m5: live fails healthcheck during bootstrap-baseline -> cleans up current & releases/<sha>
            _populate_live_root_from_source(src_fail, rt, pin_file, render_contract=False)
            with self.assertRaises(cd_release.ReleaseError) as ctx_boot_fail:
                cd_release.cmd_bootstrap_baseline(src_fail, rt, sha_fail)
            self.assertEqual(ctx_boot_fail.exception.code, "DRIVE_RECEIVE_VERIFY_FAILED")
            self.assertFalse((rt / "current").exists() or (rt / "current").is_symlink())
            self.assertFalse((rt / "releases" / sha_fail).exists())

            # Now populate live verbatim from compact-manifest src_ok while operator marker exists -> succeeds!
            _populate_live_root_from_source(src_ok, rt, pin_file, render_contract=False)
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"operator-maintenance\n")
            res = cd_release.cmd_bootstrap_baseline(src_ok, rt, sha1)
            self.assertTrue(res["ok"])
            self.assertEqual((rt / "releases" / sha1 / "deploy/vm-runtime-manifest.json").read_bytes(), (src_ok / "deploy/vm-runtime-manifest.json").read_bytes())
            self.assertEqual(marker_file.read_bytes(), b"operator-maintenance\n")
            marker_file.unlink()
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

            # M4 CLI timeout JSON output check
            slow_node = base / "slow-node.sh"
            slow_node.write_text("#!/bin/sh\nsleep 3\n", encoding="utf-8")
            os.chmod(str(slow_node), 0o755)
            to_proc = subprocess.run(
                [sys.executable, str(RELEASE_PY), "healthcheck", "--runtime-root", str(rt), "--expected-sha", sha1, "--link", str(rt / "current"), "--node-bin", str(slow_node), "--timeout-sec", "1"],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(to_proc.returncode, 1)
            err_json = json.loads(to_proc.stderr.strip())
            self.assertEqual((err_json["ok"], err_json["code"]), (False, "LANE_VERIFY_TIMEOUT"))

    def test_healthcheck_verifies_external_config_pin_without_leaking(self) -> None:
        """Minor 6: healthcheck compares PODCAST_VM_CONFIG_SHA256 in pin file against .podcast-local.json without printing values."""
        sha1 = "a" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-cfgpin-") as tmp:
            base = Path(tmp)
            src1, rt = base / "src1", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"
            _build_source_tree(src1)
            _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            cd_release.cmd_bootstrap_baseline(src1, rt, sha1)

            real_cfg_sha = _sha256_bytes((rt / ".podcast-local.json").read_bytes())
            hc_ok = cd_release.cmd_healthcheck(rt, sha1, rt / "current")
            self.assertTrue(hc_ok["ok"])
            self.assertTrue(hc_ok["config_pin_matched"])
            self.assertNotIn(real_cfg_sha, json.dumps(hc_ok))
            self.assertNotIn("keep-me-untouched", json.dumps(hc_ok))

            orig_pin = pin_file.read_bytes()
            bad_cfg_sha = "f" * 64
            pin_file.write_bytes(orig_pin.replace(real_cfg_sha.encode("ascii"), bad_cfg_sha.encode("ascii")))
            with self.assertRaises(cd_release.ReleaseError) as ctx_bad:
                cd_release.cmd_healthcheck(rt, sha1, rt / "current")
            self.assertEqual(ctx_bad.exception.code, "EXTERNAL_CONFIG_PIN_MISMATCH")
            self.assertNotIn(bad_cfg_sha, str(ctx_bad.exception))
            self.assertNotIn(real_cfg_sha, str(ctx_bad.exception))
            self.assertNotIn("keep-me-untouched", str(ctx_bad.exception))

            cli_bad = subprocess.run(
                [sys.executable, str(RELEASE_PY), "healthcheck", "--runtime-root", str(rt), "--expected-sha", sha1, "--link", str(rt / "current")],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(cli_bad.returncode, 1)
            self.assertEqual(json.loads(cli_bad.stderr)["code"], "EXTERNAL_CONFIG_PIN_MISMATCH")
            combined = cli_bad.stdout + cli_bad.stderr
            self.assertNotIn(bad_cfg_sha, combined)
            self.assertNotIn(real_cfg_sha, combined)
            self.assertNotIn("keep-me-untouched", combined)

            pin_without_cfg = b"\r\n".join(line for line in orig_pin.splitlines() if not line.startswith(b"PODCAST_VM_CONFIG_SHA256=")) + b"\r\n"
            pin_file.write_bytes(pin_without_cfg)
            with self.assertRaises(cd_release.ReleaseError) as ctx_missing:
                cd_release.cmd_healthcheck(rt, sha1, rt / "current")
            self.assertEqual(ctx_missing.exception.code, "PIN_KEY_MISSING_OR_INVALID")
            self.assertNotIn("keep-me-untouched", str(ctx_missing.exception))

    def test_completed_rollback_refuses_wrong_or_broken_target_before_marker(self) -> None:
        from unittest.mock import patch
        with tempfile.TemporaryDirectory(prefix="p3-cd-target-") as tmp:
            base = Path(tmp)
            src, rt, pin, marker = base / "src", base / "runtime", base / "pins", base / "marker"
            _build_source_tree(src)
            _setup_runtime_root(rt, pin, marker)
            _populate_live_root_from_source(src, rt, pin)
            prev, current, other = [rt / "releases" / (c * 40) for c in "abc"]
            link = rt / "current"
            cd_release.cmd_bootstrap_baseline(src, rt, prev.name)
            for target in (current, other):
                cd_release.cmd_prepare(src, rt, target, target.name)
            cd_release.cmd_activate(rt, current, link, prev_sha=prev.name)
            _, journal = cd_release._load_latest_journal_strict(rt)
            saved, before = journal.read_bytes(), self._snapshot_tree(rt, pin)
            (prev / "SHA256SUMS").write_bytes(b"broken\n")
            for target, code in ((other, "JOURNAL_TARGET_MISMATCH"), (prev, "ROLLBACK_TARGET_INVALID")):
                with self.subTest(code=code), patch.object(cd_release, "_acquire_maintenance_marker",
                                                          wraps=cd_release._acquire_maintenance_marker) as acquire:
                    with self.assertRaises(cd_release.ReleaseError) as caught:
                        cd_release.cmd_rollback(rt, target, link)
                    self.assertEqual(caught.exception.code, code)
                    acquire.assert_not_called()
                    self.assertFalse(marker.exists())
                    self.assertEqual(journal.read_bytes(), saved)
                    self.assertEqual(self._snapshot_tree(rt, pin), before)
                    self.assertTrue(cd_release.cmd_healthcheck(rt, current.name, link)["ok"])

            for held in (False, True):
                with self.subTest(marker=held):
                    if held:
                        marker.write_bytes(b"operator-hold\n")
                    proc = self._run_card("七", rt, pin, marker, PREV_SHA=other.name)
                    self.assertEqual(proc.returncode, 1, proc.stderr)
                    self.assertIn(("標記仍在 " if held else "未留標記 ") + str(marker), proc.stderr)
                    if held:
                        self.assertEqual(marker.read_bytes(), b"operator-hold\n")

    def _run_card(self, section, rt, pin, marker, **settings):
        doc = (RELEASE_PY.parent / "DEPLOY.md").read_text(encoding="utf-8")
        script = doc.split(f"## {section}、", 1)[1].split("```sh\n", 1)[1].split("\n```", 1)[0]
        env = dict(HOME=str(rt.parent), TMPDIR=str(rt.parent), PATH=os.environ["PATH"], RT=str(rt), PIN=str(pin),
                   MNT=str(marker), PODCAST_PYTHON_BIN=os.environ.get("PODCAST_PYTHON_BIN", sys.executable), **settings)
        return subprocess.run(["/bin/sh", "-c", 'launchctl() { echo "state = not running"; }\n' + script],
                              cwd=REPO_ROOT, env=env, timeout=60, capture_output=True, text=True)

    def test_rebuild_card_restores_pin_and_cleans_only_before_swap(self) -> None:
        for failure in ("missing lane", "source differs", "expected exactly one config pin", None):
            with self.subTest(failure=failure), tempfile.TemporaryDirectory(prefix="p3-cd-card-") as tmp:
                base = Path(tmp)
                src, rt, pin, marker = base / "src", base / "runtime", base / "pins", base / "marker"
                _build_source_tree(src)
                _setup_runtime_root(rt, pin, marker)
                _populate_live_root_from_source(src, rt, pin)
                sha = "a" * 40
                cd_release.cmd_bootstrap_baseline(src, rt, sha)
                current = rt / "releases" / sha
                sums = (current / "SHA256SUMS").read_bytes()
                cfg = rt / cd_release.LOCAL_CONFIG_REL
                data = json.loads(cfg.read_bytes())
                if failure == "missing lane":
                    data["enabledLanes"].pop()
                elif failure == "source differs":
                    _build_source_tree(src, bump_comment="wrong version")
                elif failure:
                    pin.write_bytes(pin.read_bytes().replace(b"PODCAST_VM_CONFIG_SHA256=", b"OLD_CONFIG="))
                cfg.write_text(json.dumps(data) + "\n", encoding="utf-8")
                original_pin = (pin.read_bytes(), stat.S_IMODE(pin.stat().st_mode))
                proc = self._run_card("六", rt, pin, marker, CURRENT_SHA=sha, SRC_DIR=str(src))
                stages = list(rt.glob(".rebuild-*"))
                if not failure:
                    self.assertEqual(proc.returncode, 0, proc.stderr)
                    self.assertFalse(marker.exists())
                    self.assertFalse(stages)
                    self.assertTrue(cd_release.cmd_healthcheck(rt, sha, rt / "current")["ok"])
                    continue
                self.assertNotEqual(proc.returncode, 0)
                self.assertTrue(marker.exists())
                self.assertEqual((current / "SHA256SUMS").read_bytes(), sums)
                if failure == "missing lane":
                    self.assertIn("missing required lane", proc.stderr)
                    self.assertEqual(len(stages), 1)
                    self.assertTrue((stages[0] / "candidate").is_dir())
                else:
                    self.assertIn(failure, proc.stderr)
                    self.assertFalse(stages)
                self.assertEqual((pin.read_bytes(), stat.S_IMODE(pin.stat().st_mode)), original_pin)
                self.assertEqual((rt / "current").resolve(), current.resolve())

    def test_rollback_after_config_rebuild_rejects_before_any_overwrite(self) -> None:
        sha1, sha2 = "a" * 40, "b" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-rebuild-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin, marker = base / "mac-pins.env", base / "state" / ".qop28-maintenance"
            _build_source_tree(src1, include_old_helper=True)
            _build_source_tree(src2, bump_comment="v2", add_new_helper=True)
            _setup_runtime_root(rt, pin, marker)
            _populate_live_root_from_source(src1, rt, pin)
            cd_release.cmd_bootstrap_baseline(src1, rt, sha1)
            rel1, rel2 = rt / "releases" / sha1, rt / "releases" / sha2
            link = rt / "current"
            cd_release.cmd_prepare(src2, rt, rel2, sha2)
            cd_release.cmd_activate(rt, rel2, link, prev_sha=sha1)

            # Re-register only current after a legitimate local config edit (§六).
            cfg = rt / ".podcast-local.json"
            old = cd_release._file_sha256(cfg)
            cfg.write_bytes(cfg.read_bytes() + b"\n")
            pin.write_bytes(pin.read_bytes().replace(old.encode(), cd_release._file_sha256(cfg).encode()))
            rel2.rename(base / "old-release")
            link.unlink()
            cd_release.cmd_bootstrap_baseline(src2, rt, sha2)
            before = self._snapshot_tree(rt, pin)
            _, journal = cd_release._load_latest_journal_strict(rt)
            saved = journal.read_bytes()
            from unittest.mock import patch
            with patch.object(cd_release, "_acquire_maintenance_marker", wraps=cd_release._acquire_maintenance_marker) as acquire:
                with self.assertRaises(cd_release.ReleaseError) as ctx:
                    cd_release.cmd_rollback(rt, rel1, link)
                acquire.assert_not_called()
            self.assertEqual(ctx.exception.code, "RELEASE_PIN_MISMATCH")
            self.assertEqual(os.readlink(link), before["link"])
            self.assertEqual(journal.read_bytes(), saved)
            self.assertEqual(self._snapshot_tree(rt, pin), before)
            self.assertFalse(marker.exists())
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha2, link)["ok"])

    def test_rollback_mid_overwrite_persists_rolling_back_and_prejournal_activate_failure_is_noop(self) -> None:
        """Minor 1 & Minor 2: ROLLING_BACK persisted before live overwrites; pre-PREPARING activate failure leaves rollback as NOOP."""
        sha1, sha2, sha3 = "a" * 40, "b" * 40, "c" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-m12-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            _build_source_tree(src1, include_old_helper=True)
            _build_source_tree(src2, bump_comment="v2", add_new_helper=True)
            _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            cd_release.cmd_bootstrap_baseline(src1, rt, sha1)

            rel1, rel2, rel3 = rt / "releases" / sha1, rt / "releases" / sha2, rt / "releases" / sha3
            cd_release.cmd_prepare(src2, rt, rel2, sha2)
            cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            cd_release.cmd_prepare(src1, rt, rel3, sha3)

            # Minor 2: simulate ENOSPC on first _atomic_write_json (before PREPARING journal is written)
            orig_write_json = cd_release._atomic_write_json
            latest_before = (rt / ".cd-journal/latest.json").read_bytes()
            tx_id_v2 = json.loads(latest_before.decode("utf-8"))["tx_id"]
            journal_v2_path = rt / ".cd-journal" / f"tx-{tx_id_v2}" / "journal.json"
            journal_v2_before = journal_v2_path.read_bytes()

            def _fail_enospc_first(path, data, mode=0o600):
                raise OSError(errno.ENOSPC, "No space left on device")

            cd_release._atomic_write_json = _fail_enospc_first
            try:
                with self.assertRaises(OSError):
                    cd_release.cmd_activate(rt, rel3, rt / "current", prev_sha=sha2)
            finally:
                cd_release._atomic_write_json = orig_write_json

            self.assertFalse(marker_file.exists())
            self.assertEqual((rt / ".cd-journal/latest.json").read_bytes(), latest_before)
            self.assertEqual(journal_v2_path.read_bytes(), journal_v2_before)

            rb_noop = cd_release.cmd_rollback(rt, rel2, rt / "current")
            self.assertEqual(rb_noop["status"], "NOTHING_TO_ROLL_BACK")
            self.assertFalse(marker_file.exists())
            self.assertEqual((rt / "current").resolve(), rel2.resolve())
            self.assertEqual(journal_v2_path.read_bytes(), journal_v2_before)
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha2, rt / "current")["ok"])

            # Minor 1: interrupt cmd_rollback during live file overwrites -> journal must already say ROLLING_BACK
            orig_write_bytes = cd_release._atomic_write_bytes
            live_restore_count = {"n": 0}

            def _crash_mid_rollback(path, data, mode):
                if path.is_relative_to(rt) and ".cd-journal" not in path.parts:
                    live_restore_count["n"] += 1
                    if live_restore_count["n"] == 2:
                        raise OSError("simulated mid-rollback crash")
                return orig_write_bytes(path, data, mode)

            cd_release._atomic_write_bytes = _crash_mid_rollback
            try:
                with self.assertRaises(OSError):
                    cd_release.cmd_rollback(rt, rel1, rt / "current")
            finally:
                cd_release._atomic_write_bytes = orig_write_bytes

            self.assertTrue(marker_file.exists())
            mid_journal = json.loads(journal_v2_path.read_text(encoding="utf-8"))
            self.assertEqual(mid_journal["state"], "ROLLING_BACK")
            self.assertTrue(mid_journal["mutated"])

            # Even if operator removes marker and lock is busy, ROLLING_BACK must keep freshly placed marker!
            marker_file.unlink()
            prod_lock = rt / "podcast/.tmp/post-close/producer.lock"
            prod_lock.parent.mkdir(parents=True, exist_ok=True)
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                with self.assertRaises(cd_release.ReleaseError) as ctx_rb_busy:
                    cd_release.cmd_rollback(rt, rel1, rt / "current", lock_wait_sec=0.0)
                self.assertEqual(ctx_rb_busy.exception.code, "RUNTIME_LOCK_BUSY")
                self.assertTrue(marker_file.exists(), "Minor 1: ROLLING_BACK must keep marker on lock busy!")
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)

            rb_done = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(rb_done["status"], "ROLLED_BACK")
            self.assertFalse(marker_file.exists())
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

    def test_real_cd_puller_gates_windows_auto_rollback_and_deploy(self) -> None:
        """2026-12-11 rules & Minor 7/9/10/11: isolated real cd_puller auto-rollback drill + DEPLOYED + new gates."""
        if not JCV_OPS_PULLER.is_file():
            self.skipTest(f"real jcv-ops cd_puller not present: {JCV_OPS_PULLER}")

        tmp_root = REPO_ROOT / ".tmp"
        tmp_root.mkdir(exist_ok=True)
        save_receipt = os.environ.get("PODCAST_SAVE_REHEARSAL") == "1"
        if save_receipt:
            tested_head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO_ROOT, text=True).strip()
            puller_sha = _sha256_bytes(JCV_OPS_PULLER.read_bytes())
        with tempfile.TemporaryDirectory(prefix="cd-puller-test-", dir=str(tmp_root)) as tmp:
            base = Path(tmp)
            with _isolated_cd_puller(base) as iso:
                cd_puller = iso["mod"]
                if not hasattr(cd_puller, "BUSY_EXIT_CODE"):
                    self.skipTest(f"cd_puller lacks JO-73 BUSY_EXIT_CODE support: {JCV_OPS_PULLER}")
                no_tg_env = iso["no_tg_env"]
                tg_dispatches = iso["tg_dispatches"]
                tg_sends = iso["tg_sends"]
                tg_env_reads = iso["tg_env_reads"]
                opened_paths = iso["opened_paths"]
                jcv_cfg_real = os.path.realpath(os.path.expanduser("~/.config/jcv"))

                def _git(cwd: Path, *args: str) -> str:
                    cp = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False)
                    self.assertEqual(cp.returncode, 0, f"git {' '.join(args)} failed: {cp.stderr}")
                    return cp.stdout.strip()

                # 1. Bare git repo + working tree for window & manual_gate_paths cases
                remote_git = base / "remote.git"
                remote_git.mkdir()
                _git(remote_git, "init", "--bare", "-b", "release/p3-drive-flow-v3")
                work = base / "work"
                work.mkdir()
                _git(work, "init", "-b", "release/p3-drive-flow-v3")
                _git(work, "config", "user.email", "cd4-test@example.com")
                _git(work, "config", "user.name", "CD4 Test")

                gate_rt = base / "gate-rt"
                gate_rt.mkdir()
                c_doc = json.loads(CD_JSON.read_text(encoding="utf-8"))
                c_doc["components"][0]["runtime_root"] = str(gate_rt)
                (work / "deploy").mkdir(parents=True, exist_ok=True)
                (work / "deploy/cd.json").write_text(json.dumps(c_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                contract_sha = hashlib.sha256((work / "deploy/cd.json").read_bytes()).hexdigest()
                for rel, body in (
                    ("podcast/tools/run-drive-receive-tick.py", "#!/usr/bin/env python3\n# v1\n"),
                    ("deploy/vm-runtime-manifest.json", '{"files":[]}\n'),
                    (".host-runtime/bin/jcv-podcast-lane.sh", "#!/bin/sh\necho lane\n"),
                    ("package-lock.json", '{"lockfileVersion":3}\n'),
                    ("deploy/cd/release.py", "# cd release v1\n"),
                    ("scripts/ci/ci_scope.py", "# ci scope v1\n"),
                    ("deploy/systemd-user/jcv-podcast-drive-feed.service", "[Unit]\n"),
                ):
                    p = work / rel
                    p.parent.mkdir(parents=True, exist_ok=True)
                    p.write_text(body, encoding="utf-8")
                _git(work, "add", "-A")
                _git(work, "commit", "-m", "base")
                _git(work, "remote", "add", "origin", str(remote_git))
                _git(work, "push", "-u", "origin", "release/p3-drive-flow-v3")
                sha_base = _git(work, "rev-parse", "HEAD")
                (gate_rt / "releases" / sha_base).mkdir(parents=True, exist_ok=True)
                (gate_rt / "current").symlink_to(gate_rt / "releases" / sha_base)

                cd_root = base / "cd-root"
                cd_root.mkdir()
                reg = {
                    "schema": cd_puller.vc.REGISTRY_SCHEMA,
                    "cd_root": str(cd_root),
                    "allow_local_remotes": True,
                    "require_ssd_mounted": False,
                    "telegram": {"env_file": str(no_tg_env)},
                    "repos": [
                        {
                            "repo": "qw2811569/jcv-podcast",
                            "enabled": True,
                            "release_branch": "release/p3-drive-flow-v3",
                            "git_url": str(remote_git),
                            "approved_contract_sha256": contract_sha,
                            "allowed_runtime_roots": [str(base)],
                            "allowed_lock_roots": [str(base)],
                        }
                    ],
                }
                state_init = {
                    "schema": "jcv.cd-state/v1",
                    "repos": {
                        "qw2811569/jcv-podcast": {
                            "last_completed_sha": sha_base,
                            "ci_green_sha": None,
                            "approved_contract_sha256": contract_sha,
                            "ci_cache": {},
                            "blocked_shas": {},
                            "manual_gate_shas": {},
                        }
                    },
                    "components": {
                        "podcast-runtime": {
                            "repo": "qw2811569/jcv-podcast",
                            "current_sha": sha_base,
                            "prev_sha": None,
                            "consecutive_failures": 0,
                        }
                    },
                }

                # Case A: modify only podcast/tools/*.py + reseal deploy/vm-runtime-manifest.json
                cd_puller.atomic_write_json(cd_root / "state.json", state_init)
                _git(work, "checkout", "-B", "release/p3-drive-flow-v3", sha_base)
                (work / "podcast/tools/run-drive-receive-tick.py").write_text("#!/usr/bin/env python3\n# v2\n", encoding="utf-8")
                (work / "deploy/vm-runtime-manifest.json").write_text('{"files":[{"path":"podcast/tools/run-drive-receive-tick.py"}]}\n', encoding="utf-8")
                _git(work, "add", "-A")
                _git(work, "commit", "-m", "update product code and reseal manifest")
                _git(work, "push", "-f", "origin", "release/p3-drive-flow-v3")

                thu_open = datetime(2026, 12, 17, 10, 15, tzinfo=TAIPEI_TZ).astimezone(timezone.utc)
                wed_blk = datetime(2026, 12, 16, 16, 0, tzinfo=TAIPEI_TZ).astimezone(timezone.utc)
                fri_blk = datetime(2026, 12, 18, 16, 0, tzinfo=TAIPEI_TZ).astimezone(timezone.utc)

                res_open = cd_puller.run_once(reg, now_utc=thu_open, dry_run=True, budget_sec=1200)
                self.assertEqual(res_open["repos"][0]["status"], "WOULD_DEPLOY", res_open)
                self.assertEqual(res_open["repos"][0]["prev_sha"], sha_base, res_open)
                res_wed = cd_puller.run_once(reg, now_utc=wed_blk, dry_run=True, budget_sec=1200)
                self.assertEqual(res_wed["repos"][0]["status"], "WAIT_WINDOW", res_wed)
                res_fri = cd_puller.run_once(reg, now_utc=fri_blk, dry_run=True, budget_sec=1200)
                self.assertEqual(res_fri["repos"][0]["status"], "WAIT_WINDOW", res_fri)

                # Case B: each gate category hits MANUAL_GATE via real cd_puller
                for gate_rel in (
                    "deploy/cd/release.py",
                    "deploy/cd/manual/migration.md",
                    "deploy/launchd/local.jcv.podcast.new.plist",
                    "local.jcv.podcast.root.plist",
                    ".host-runtime/bin/jcv-podcast-lane.sh",
                    "deploy/runtime-external-inputs.json",
                    "deploy/drive-candidate-runtime.production.json",
                    "package-lock.json",
                ):
                    cd_puller.atomic_write_json(cd_root / "state.json", state_init)
                    _git(work, "checkout", "-B", "release/p3-drive-flow-v3", sha_base)
                    gp = work / gate_rel
                    gp.parent.mkdir(parents=True, exist_ok=True)
                    gp.write_text(f"# modified {gate_rel}\n", encoding="utf-8")
                    _git(work, "add", "-A")
                    _git(work, "commit", "-m", f"touch {gate_rel}")
                    _git(work, "push", "-f", "origin", "release/p3-drive-flow-v3")
                    res_gate = cd_puller.run_once(reg, now_utc=thu_open, dry_run=True, budget_sec=1200)
                    self.assertEqual(res_gate["repos"][0]["status"], "MANUAL_GATE", f"{gate_rel}: {res_gate}")
                    self.assertIn(gate_rel, res_gate["repos"][0]["detail"])

                # Case C: dry_run=False on .plist commit asserts stubbed Telegram message content & zero real sends/file reads
                cd_puller.atomic_write_json(cd_root / "state.json", state_init)
                _git(work, "checkout", "-B", "release/p3-drive-flow-v3", sha_base)
                plist_p = work / "deploy/launchd/local.jcv.podcast.new.plist"
                plist_p.parent.mkdir(parents=True, exist_ok=True)
                plist_p.write_text("<plist>new-job</plist>\n", encoding="utf-8")
                _git(work, "add", "-A")
                _git(work, "commit", "-m", "add plist")
                _git(work, "push", "-f", "origin", "release/p3-drive-flow-v3")
                res_gate_live = cd_puller.run_once(reg, now_utc=thu_open, dry_run=False, budget_sec=1200)
                self.assertEqual(res_gate_live["repos"][0]["status"], "MANUAL_GATE", res_gate_live)
                self.assertTrue(any(("[CD 人工閘門]" in msg or "這版需要人看" in msg) and "local.jcv.podcast.new.plist" in msg for _, msg in tg_dispatches), tg_dispatches)

                # Case D: dry_run=False isolated auto-rollback drill (v1 -> failing v2 -> ROLLED_BACK to v1)
                drill_rt = base / "drill-rt"
                drill_pin, drill_marker = base / "drill-pins.env", base / "drill-state" / ".qop28-maintenance"
                drill_src = base / "drill-src"
                drill_remote = base / "drill-remote.git"
                drill_cd = base / "drill-cd"
                drill_receipts = base / "drill-receipts"
                drill_rstate = base / "drill-replay-state"
                drill_replay_py = base / "drill-replay.py"
                drill_replay_cfg = base / "drill-replay-cfg.json"
                drill_replay_calls = base / "drill-replay-calls.json"
                drill_remote.mkdir()
                drill_cd.mkdir()
                drill_receipts.mkdir()
                drill_rstate.mkdir()
                drill_replay_cfg.write_text("{}\n", encoding="utf-8")
                drill_replay_calls.write_text("{}\n", encoding="utf-8")
                drill_inputs = "1" * 64
                (drill_receipts / "inputs.sha256").write_text(f"{drill_inputs}  fixtures\n", encoding="utf-8")
                drill_replay_py.write_text(
                    "import argparse, json, sys\nfrom pathlib import Path\n"
                    "p = argparse.ArgumentParser(); p.add_argument('target')\n"
                    "p.add_argument('--release', required=True); p.add_argument('--baseline', required=True)\n"
                    "p.add_argument('--repo', required=True); p.add_argument('--reasons', required=True); a = p.parse_args()\n"
                    f"calls_p = Path({str(drill_replay_calls)!r})\n"
                    "calls = json.loads(calls_p.read_text(encoding='utf-8'))\n"
                    "entry = calls.setdefault(a.release, {'count': 0, 'repos': []})\n"
                    "entry['count'] += 1; entry['repos'].append(a.repo)\n"
                    "calls_p.write_text(json.dumps(calls))\n"
                    f"cfg = json.loads(Path({str(drill_replay_cfg)!r}).read_text(encoding='utf-8'))\n"
                    "raw_diffs = cfg.get(a.release, [])\n"
                    "reasons = json.loads(Path(a.reasons).read_text(encoding='utf-8'))\n"
                    "diffs = [{**d, 'reason': next((r['reason'] for r in reasons if r['episode'] == d['episode'] and r['file'] == d['file'] and r['old_sha256'] == d['old_sha256'] and r['new_sha256'] == d['new_sha256'] and r['reason'].strip()), None)} for d in raw_diffs]\n"
                    "good = all(d['reason'] for d in diffs)\n"
                    f"out = Path({str(drill_receipts)!r}) / a.target; out.mkdir(parents=True, exist_ok=True)\n"
                    f"r = {{'schema':'jcv.podcast-replay/v1','target':a.target,'release_sha':a.release,'baseline_sha':a.baseline,'inputs_sha256':{drill_inputs!r},"
                    "'episodes':['EP82','EP83','EP84'],'expected_outputs':{'EP82':1,'EP83':1,'EP84':1},'compared':{'EP82':1,'EP83':1,'EP84':1},"
                    "'differences':diffs,'expectations':[{'episode':'EP82','name':'ok','ok':True},{'episode':'EP83','name':'ok','ok':True},{'episode':'EP84','name':'ok','ok':True}],'result':'pass' if good else 'fail'}\n"
                    "(out / (a.release + '.json')).write_text(json.dumps(r, ensure_ascii=False) + '\\n')\n"
                    "sys.exit(0 if good else 1)\n",
                    encoding="utf-8",
                )
                _git(drill_remote, "init", "--bare", "-b", "release/p3-drive-flow-v3")

                _setup_runtime_root(drill_rt, drill_pin, drill_marker, use_override=False)
                _build_source_tree(drill_src, localize_runtime_root=drill_rt)
                shutil.copyfile(str(REPO_ROOT / "deploy/cd/replay_gate.py"), str(drill_src / "deploy/cd/replay_gate.py"))
                os.chmod(str(drill_src / "deploy/cd/replay_gate.py"), 0o755)
                drill_m_sha = _sha256_bytes((drill_src / "deploy/vm-runtime-manifest.json").read_bytes())
                (drill_src / "deploy/cd/replay-result.json").write_text(
                    json.dumps({"schema": "jcv.podcast-replay-result/v1", "vm_runtime_manifest_sha256": drill_m_sha, "fixture_set": drill_inputs, "differences": []}) + "\n",
                    encoding="utf-8",
                )
                drill_c = json.loads(CD_JSON.read_text(encoding="utf-8"))
                drill_c["components"][0]["runtime_root"] = str(drill_rt)
                drill_c["components"][0]["prepare_release"][0].extend([
                    "--replay-script", str(drill_replay_py),
                    "--receipts-dir", str(drill_receipts),
                    "--state-dir", str(drill_rstate),
                ])
                (drill_src / "deploy/cd.json").write_text(json.dumps(drill_c, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                drill_contract_sha = hashlib.sha256((drill_src / "deploy/cd.json").read_bytes()).hexdigest()

                _git(drill_src, "init", "-b", "release/p3-drive-flow-v3")
                _git(drill_src, "config", "user.email", "cd4-test@example.com")
                _git(drill_src, "config", "user.name", "CD4 Test")
                _git(drill_src, "add", "-A")
                _git(drill_src, "commit", "-m", "v1 baseline")
                _git(drill_src, "remote", "add", "origin", str(drill_remote))
                _git(drill_src, "push", "-u", "origin", "release/p3-drive-flow-v3")
                drill_sha1 = _git(drill_src, "rev-parse", "HEAD")

                _populate_live_root_from_source(drill_src, drill_rt, drill_pin, render_contract=False)
                self.assertTrue(cd_release.cmd_bootstrap_baseline(drill_src, drill_rt, drill_sha1)["ok"])

                # Update ONLY run-drive-receive-tick.py to fail healthcheck + reseal manifest (no gate hits!)
                (drill_src / "podcast/tools/run-drive-receive-tick.py").write_text(FIXTURE_TICK_FAIL_PY, encoding="utf-8")
                os.chmod(str(drill_src / "podcast/tools/run-drive-receive-tick.py"), 0o755)
                m_doc = json.loads((drill_src / "deploy/vm-runtime-manifest.json").read_text(encoding="utf-8"))
                for row in m_doc["files"]:
                    if row["path"] == "podcast/tools/run-drive-receive-tick.py":
                        row["sha256"] = _sha256_bytes((drill_src / row["path"]).read_bytes())
                (drill_src / "deploy/vm-runtime-manifest.json").write_text(json.dumps(m_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                _git(drill_src, "add", "podcast/tools/run-drive-receive-tick.py", "deploy/vm-runtime-manifest.json")
                _git(drill_src, "commit", "-m", "v2 failing tick")
                _git(drill_src, "push", "origin", "release/p3-drive-flow-v3")
                drill_sha2 = _git(drill_src, "rev-parse", "HEAD")

                drill_reg = {
                    "schema": cd_puller.vc.REGISTRY_SCHEMA,
                    "cd_root": str(drill_cd),
                    "allow_local_remotes": True,
                    "require_ssd_mounted": False,
                    "telegram": {"env_file": str(no_tg_env)},
                    "repos": [
                        {
                            "repo": "qw2811569/jcv-podcast",
                            "enabled": True,
                            "release_branch": "release/p3-drive-flow-v3",
                            "git_url": str(drill_remote),
                            "approved_contract_sha256": drill_contract_sha,
                            "allowed_runtime_roots": [str(base)],
                            "allowed_lock_roots": [str(base)],
                        }
                    ],
                }
                cd_puller.atomic_write_json(
                    drill_cd / "state.json",
                    {
                        "schema": "jcv.cd-state/v1",
                        "repos": {
                            "qw2811569/jcv-podcast": {
                                "last_completed_sha": drill_sha1,
                                "ci_green_sha": None,
                                "approved_contract_sha256": drill_contract_sha,
                                "ci_cache": {},
                                "blocked_shas": {},
                                "manual_gate_shas": {},
                            }
                        },
                        "components": {
                            "podcast-runtime": {
                                "repo": "qw2811569/jcv-podcast",
                                "current_sha": drill_sha1,
                                "prev_sha": None,
                                "consecutive_failures": 0,
                            }
                        },
                    },
                )
                res_rb = cd_puller.run_once(drill_reg, now_utc=thu_open, dry_run=False, budget_sec=1200)
                self.assertEqual(res_rb["repos"][0]["status"], "ROLLED_BACK", res_rb)
                self.assertEqual((drill_rt / "current").resolve(), (drill_rt / "releases" / drill_sha1).resolve())
                self.assertFalse(drill_marker.exists())
                self.assertEqual((drill_rt / "podcast/tools/run-drive-receive-tick.py").read_text(encoding="utf-8"), FIXTURE_TICK_OK_TEMPLATE.format())

                # Case D2 (t11 Point 5): Rolled-back SHA must NOT be re-deployed on the next tick
                res_reattempt = cd_puller.run_once(drill_reg, now_utc=thu_open, dry_run=False, budget_sec=1200)
                self.assertEqual(res_reattempt["repos"][0]["status"], "BLOCKED_SHA", res_reattempt)

                # Minor 7: Prove v1 -> v2 switch actually happened and rolled back via journal & receipt
                drill_latest = json.loads((drill_rt / ".cd-journal/latest.json").read_text(encoding="utf-8"))
                drill_journal = json.loads((drill_rt / ".cd-journal" / f"tx-{drill_latest['tx_id']}" / "journal.json").read_text(encoding="utf-8"))
                self.assertEqual(drill_journal["state"], "ROLLED_BACK")
                self.assertTrue(isinstance(drill_journal.get("rolled_back_at_utc"), str) and bool(drill_journal["rolled_back_at_utc"]))
                self.assertEqual(drill_journal["from_sha"], drill_sha1)
                self.assertEqual(drill_journal["target_sha"], drill_sha2)

                rb_receipt = json.loads(Path(res_rb["repos"][0]["receipt_path"]).read_text(encoding="utf-8"))
                steps_by_phase = {s["phase"]: s for s in rb_receipt["steps"]}
                self.assertEqual(steps_by_phase["activate"]["returncode"], 0)
                self.assertEqual(steps_by_phase["healthcheck"]["returncode"], 1)
                self.assertIn("DRIVE_RECEIVE_VERIFY_FAILED", steps_by_phase["healthcheck"]["stderr_tail"])
                self.assertEqual(steps_by_phase["rollback"]["returncode"], 0)
                self.assertIn("ROLLED_BACK", steps_by_phase["rollback"]["stdout_tail"])
                self.assertEqual(steps_by_phase["rollback_healthcheck"]["returncode"], 0)
                self.assertTrue(any(("[CD 回退]" in msg or "已自動退回前一版" in msg) and drill_sha1[:12] in msg and drill_sha2[:12] in msg for _, msg in tg_dispatches), tg_dispatches)

                # Case E (M1): Busy lock returns WAIT_BUSY (not WAIT_WINDOW), notifies WAIT_TOO_LONG once after >1h, then DEPLOYED
                (drill_src / "podcast/tools/run-drive-receive-tick.py").write_text(FIXTURE_TICK_OK_TEMPLATE.format(), encoding="utf-8")
                os.chmod(str(drill_src / "podcast/tools/run-drive-receive-tick.py"), 0o755)
                trig_src = drill_src / "podcast/tools/post-close-trigger.sh"
                trig_src.write_text(trig_src.read_text(encoding="utf-8") + "\n# v3 deployed\n", encoding="utf-8")
                os.chmod(str(trig_src), 0o755)
                m_doc3 = json.loads((drill_src / "deploy/vm-runtime-manifest.json").read_text(encoding="utf-8"))
                for row in m_doc3["files"]:
                    row["sha256"] = _sha256_bytes((drill_src / row["path"]).read_bytes())
                (drill_src / "deploy/vm-runtime-manifest.json").write_text(json.dumps(m_doc3, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                _git(drill_src, "add", "podcast/tools/run-drive-receive-tick.py", "podcast/tools/post-close-trigger.sh", "deploy/vm-runtime-manifest.json")
                _git(drill_src, "commit", "-m", "v3 healthy release")
                _git(drill_src, "push", "origin", "release/p3-drive-flow-v3")
                drill_sha3 = _git(drill_src, "rev-parse", "HEAD")

                busy_lock_p = drill_rt / "podcast/.tmp/post-close/producer.lock"
                busy_lock_p.parent.mkdir(parents=True, exist_ok=True)
                busy_fd = os.open(str(busy_lock_p), os.O_CREAT | os.O_RDWR, 0o600)
                fcntl.flock(busy_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                try:
                    for offset_min in (0, 30, 65, 70):
                        res_busy = cd_puller.run_once(drill_reg, now_utc=thu_open + timedelta(minutes=offset_min), dry_run=False, budget_sec=1200)
                        self.assertEqual(res_busy["repos"][0]["status"], "WAIT_BUSY", res_busy)
                    wait_msgs = [msg for _, msg in tg_dispatches if "等超過 60 分鐘" in msg]
                    self.assertEqual(len(wait_msgs), 1, tg_dispatches)
                finally:
                    fcntl.flock(busy_fd, fcntl.LOCK_UN)
                    os.close(busy_fd)

                res_dep = cd_puller.run_once(drill_reg, now_utc=thu_open + timedelta(minutes=75), dry_run=False, budget_sec=1200)
                self.assertEqual(res_dep["repos"][0]["status"], "DEPLOYED", res_dep)
                self.assertEqual((drill_rt / "current").resolve(), (drill_rt / "releases" / drill_sha3).resolve())
                dep_latest = json.loads((drill_rt / ".cd-journal/latest.json").read_text(encoding="utf-8"))
                dep_journal = json.loads((drill_rt / ".cd-journal" / f"tx-{dep_latest['tx_id']}" / "journal.json").read_text(encoding="utf-8"))
                self.assertEqual(dep_journal["state"], "COMPLETED")
                self.assertEqual(dep_journal["from_sha"], drill_sha1)
                self.assertEqual(dep_journal["target_sha"], drill_sha3)
                self.assertTrue(any(("[CD 成功]" in msg or "裝好了" in msg) and drill_sha3[:12] in msg for _, msg in tg_dispatches), tg_dispatches)
                self.assertTrue(cd_release.cmd_healthcheck(drill_rt, drill_sha3, drill_rt / "current")["ok"])

                # Case F (m5): WAIT_HUMAN -> supplement reason -> DEPLOYED, auto-discovering engine bare mirror, replay called once
                trig_src.write_text(trig_src.read_text(encoding="utf-8") + "\n# v4 human reason\n", encoding="utf-8")
                os.chmod(str(trig_src), 0o755)
                m_doc4 = json.loads((drill_src / "deploy/vm-runtime-manifest.json").read_text(encoding="utf-8"))
                for row in m_doc4["files"]:
                    row["sha256"] = _sha256_bytes((drill_src / row["path"]).read_bytes())
                (drill_src / "deploy/vm-runtime-manifest.json").write_text(json.dumps(m_doc4, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                _git(drill_src, "add", "podcast/tools/post-close-trigger.sh", "deploy/vm-runtime-manifest.json")
                _git(drill_src, "commit", "-m", "v4 needs human reason")
                _git(drill_src, "push", "origin", "release/p3-drive-flow-v3")
                drill_sha4 = _git(drill_src, "rev-parse", "HEAD")

                v4_diff = {"episode": "EP84", "file": "out.json", "old_sha256": "a" * 64, "new_sha256": "b" * 64}
                drill_replay_cfg.write_text(json.dumps({drill_sha4: [v4_diff]}), encoding="utf-8")
                res_human = cd_puller.run_once(drill_reg, now_utc=thu_open + timedelta(minutes=80), dry_run=False, budget_sec=1200)
                self.assertEqual(res_human["repos"][0]["status"], "WAIT_HUMAN", res_human)
                self.assertTrue(any("要人看過才裝" in msg and drill_sha4[:12] in msg for _, msg in tg_dispatches), tg_dispatches)
                calls_after_human = json.loads(drill_replay_calls.read_text(encoding="utf-8"))
                self.assertEqual(calls_after_human[drill_sha4]["count"], 1, calls_after_human)
                expected_mirror = (drill_cd / "mirrors" / "qw2811569__jcv-podcast.git").resolve()
                self.assertEqual(Path(calls_after_human[drill_sha4]["repos"][0]).resolve(), expected_mirror)

                (drill_rstate / f"reasons-{drill_sha3}-{drill_sha4}.json").write_text(
                    json.dumps([{**v4_diff, "reason": "已補原因"}], ensure_ascii=False), encoding="utf-8",
                )
                res_v4_dep = cd_puller.run_once(drill_reg, now_utc=thu_open + timedelta(minutes=85), dry_run=False, budget_sec=1200)
                self.assertEqual(res_v4_dep["repos"][0]["status"], "DEPLOYED", res_v4_dep)
                calls_after_dep = json.loads(drill_replay_calls.read_text(encoding="utf-8"))
                self.assertEqual(calls_after_dep[drill_sha4]["count"], 1, "supplemented reason must not rerun replay")
                self.assertEqual((drill_rt / "current").resolve(), (drill_rt / "releases" / drill_sha4).resolve())
                self.assertTrue(cd_release.cmd_healthcheck(drill_rt, drill_sha4, drill_rt / "current")["ok"])

                # Case G (M4): Healthcheck fails while producer.lock is held 5s (> 3s default) -> rollback waits and succeeds
                hc5_started = base / "hc5-started"
                hc5_locked = base / "hc5-locked"
                tick_src5 = drill_src / "podcast/tools/run-drive-receive-tick.py"
                tick_src5.write_text(
                    "#!/usr/bin/env python3\nimport sys, time\nfrom pathlib import Path\n"
                    f"Path({str(hc5_started)!r}).write_text('1')\n"
                    f"deadline = time.monotonic() + 5.0\n"
                    f"while not Path({str(hc5_locked)!r}).exists() and time.monotonic() < deadline:\n"
                    "    time.sleep(0.05)\n"
                    "sys.stderr.write('SIMULATED_HC5_FAIL\\n')\nsys.exit(1)\n",
                    encoding="utf-8",
                )
                os.chmod(str(tick_src5), 0o755)
                m_doc5 = json.loads((drill_src / "deploy/vm-runtime-manifest.json").read_text(encoding="utf-8"))
                for row in m_doc5["files"]:
                    row["sha256"] = _sha256_bytes((drill_src / row["path"]).read_bytes())
                (drill_src / "deploy/vm-runtime-manifest.json").write_text(json.dumps(m_doc5, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                _git(drill_src, "add", "podcast/tools/run-drive-receive-tick.py", "deploy/vm-runtime-manifest.json")
                _git(drill_src, "commit", "-m", "v5 failing healthcheck with busy rollback")
                _git(drill_src, "push", "origin", "release/p3-drive-flow-v3")
                drill_sha5 = _git(drill_src, "rev-parse", "HEAD")

                holder_state = {"acquired": False}

                def _hold_lock_during_rollback() -> None:
                    deadline = time.monotonic() + 20.0
                    while not hc5_started.exists() and time.monotonic() < deadline:
                        time.sleep(0.05)
                    if not hc5_started.exists():
                        return
                    lp = drill_rt / "podcast/.tmp/post-close/producer.lock"
                    lp.parent.mkdir(parents=True, exist_ok=True)
                    fd = os.open(str(lp), os.O_CREAT | os.O_RDWR, 0o600)
                    try:
                        fcntl.flock(fd, fcntl.LOCK_EX)
                        holder_state["acquired"] = True
                        hc5_locked.write_text("1", encoding="utf-8")
                        time.sleep(5.0)
                    finally:
                        fcntl.flock(fd, fcntl.LOCK_UN)
                        os.close(fd)

                holder = threading.Thread(target=_hold_lock_during_rollback, daemon=True)
                holder.start()
                res_rb5 = cd_puller.run_once(drill_reg, now_utc=thu_open + timedelta(minutes=90), dry_run=False, budget_sec=1200)
                holder.join(timeout=15)
                self.assertTrue(holder_state["acquired"], "lock holder did not acquire producer.lock during healthcheck")
                self.assertEqual(res_rb5["repos"][0]["status"], "ROLLED_BACK", res_rb5)
                self.assertEqual((drill_rt / "current").resolve(), (drill_rt / "releases" / drill_sha4).resolve())
                self.assertTrue(cd_release.cmd_healthcheck(drill_rt, drill_sha4, drill_rt / "current")["ok"])

                # Assert Telegram & ~/.config/jcv isolation
                self.assertEqual(tg_sends, [])
                self.assertTrue(len(tg_env_reads) >= 3)
                self.assertTrue(all(p == str(no_tg_env) for p in tg_env_reads), tg_env_reads)
                self.assertFalse(any("portfolio-runtime.env" in p or os.path.realpath(os.path.expanduser(p)).startswith(jcv_cfg_real) for p in opened_paths))

                # Bind the verified transaction to the same code before and after the drill.
                if save_receipt:
                    receipt_dir = tmp_root / "rehearsal-receipt"
                    receipt_dir.mkdir(exist_ok=True)
                    receipt = {k: drill_journal[k] for k in ("tx_id", "from_sha", "target_sha", "rolled_back_at_utc", "state")}
                    receipt.update(tested_head_sha=tested_head, cd_puller_sha256=puller_sha)
                    receipt["steps"] = [
                        {"phase": phase, "returncode": steps_by_phase[phase]["returncode"]}
                        for phase in ("activate", "healthcheck", "rollback", "rollback_healthcheck")
                    ]
                    out = receipt_dir / f"{drill_latest['tx_id']}.json"
                    self.assertEqual(receipt.get("tested_head_sha"), _git(REPO_ROOT, "rev-parse", "HEAD"))
                    self.assertEqual(receipt.get("cd_puller_sha256"), _sha256_bytes(JCV_OPS_PULLER.read_bytes()))
                    self.assertEqual(receipt.get("tx_id"), out.stem)
                    with out.open("x", encoding="utf-8") as fh:
                        json.dump(receipt, fh, indent=2)
                        fh.write("\n")
                    print(f"Rehearsal receipt: {out}")

    def test_busy_exit_75_post_mutation_non_75_and_prod_wait_120(self) -> None:
        from unittest.mock import patch
        self.assertEqual(
            cd_release._default_lock_wait_sec(
                Path(cd_release.PROD_RUNTIME_ROOT), {}, None, prod_default=cd_release.PROD_ACTIVATE_LOCK_WAIT_SEC
            ),
            120.0,
        )
        sha1, sha2 = "a" * 40, "b" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-busy75-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"
            _build_source_tree(src1, include_old_helper=True)
            _build_source_tree(src2, bump_comment="v2", add_new_helper=True)
            _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            cd_release.cmd_bootstrap_baseline(src1, rt, sha1)
            rel1, rel2 = rt / "releases" / sha1, rt / "releases" / sha2
            cd_release.cmd_prepare(src2, rt, rel2, sha2)
            snap0 = self._snapshot_tree(rt, pin_file)

            # 1. Busy launchd lane -> preflight & activate exit 75
            with patch.object(cd_release, "_running_podcast_lanes", return_value=["local.jcv.podcast.postclose"]):
                self.assertEqual(cd_release.main(["preflight", "--source-dir", str(src2), "--runtime-root", str(rt), "--prev-sha", sha1]), 75)
                self.assertEqual(cd_release.main(["activate", "--runtime-root", str(rt), "--target", str(rel2), "--link", str(rt / "current"), "--prev-sha", sha1]), 75)
            self.assertFalse(marker_file.exists())
            self.assertEqual(self._snapshot_tree(rt, pin_file), snap0)
            j_lane, _ = cd_release._load_latest_journal_strict(rt)
            self.assertEqual((j_lane["state"], j_lane["mutated"]), ("ABORTED", False))

            # 2. Busy lock -> preflight & activate exit 75
            prod_lock = rt / "podcast/.tmp/post-close/producer.lock"
            prod_lock.parent.mkdir(parents=True, exist_ok=True)
            lock_fd = os.open(str(prod_lock), os.O_CREAT | os.O_RDWR, 0o600)
            fcntl.flock(lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                self.assertEqual(cd_release.main(["preflight", "--source-dir", str(src2), "--runtime-root", str(rt), "--prev-sha", sha1]), 75)
                self.assertEqual(cd_release.main(["activate", "--runtime-root", str(rt), "--target", str(rel2), "--link", str(rt / "current"), "--prev-sha", sha1]), 75)
                # Mutation witness: changing EXIT_BUSY to 1 must disagree with 75
                with patch.object(cd_release, "EXIT_BUSY", 1):
                    self.assertNotEqual(cd_release.main(["preflight", "--source-dir", str(src2), "--runtime-root", str(rt), "--prev-sha", sha1]), 75)
            finally:
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
                os.close(lock_fd)
            self.assertFalse(marker_file.exists())
            self.assertEqual(self._snapshot_tree(rt, pin_file), snap0)

            # 3. Existing operator marker -> preflight & activate exit 75, marker preserved
            marker_file.parent.mkdir(parents=True, exist_ok=True)
            marker_file.write_bytes(b"operator-hold\n")
            self.assertEqual(cd_release.main(["preflight", "--source-dir", str(src2), "--runtime-root", str(rt), "--prev-sha", sha1]), 75)
            self.assertEqual(cd_release.main(["activate", "--runtime-root", str(rt), "--target", str(rel2), "--link", str(rt / "current"), "--prev-sha", sha1]), 75)
            self.assertEqual(marker_file.read_bytes(), b"operator-hold\n")
            self.assertEqual(self._snapshot_tree(rt, pin_file), snap0)
            marker_file.unlink()

            # 4. Post-mutation failure (even with a busy ReleaseError code) MUST return 1, keep marker, and rollback cleanly
            orig_write_bytes = cd_release._atomic_write_bytes
            def _fail_after_mutate(path, data, mode):
                if path == rt / "deploy/vm-runtime-manifest.json":
                    raise cd_release.ReleaseError("RUNTIME_LOCK_BUSY", "simulated post-mutation error", retryable_busy=True)
                return orig_write_bytes(path, data, mode)

            with patch.object(cd_release, "_atomic_write_bytes", side_effect=_fail_after_mutate):
                rc_fail = cd_release.main(["activate", "--runtime-root", str(rt), "--target", str(rel2), "--link", str(rt / "current"), "--prev-sha", sha1])
            self.assertEqual(rc_fail, 1)
            self.assertTrue(marker_file.exists())
            j_fail, _ = cd_release._load_latest_journal_strict(rt)
            self.assertEqual((j_fail["state"], j_fail["mutated"]), ("FAILED", True))
            rb = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(rb["status"], "ROLLED_BACK")
            self.assertFalse(marker_file.exists())
            self.assertEqual(self._snapshot_tree(rt, pin_file), snap0)

    def test_jp131_upgrade_and_rollback_preserve_tpex_live_ledger(self) -> None:
        sha1, sha2 = "1" * 40, "2" * 40
        live_rel = "podcast/data/tpex-corporate-actions.live.json"
        with tempfile.TemporaryDirectory(prefix="p3-cd-jp131-") as tmp:
            base = Path(tmp)
            src1, src2, rt = base / "src1", base / "src2", base / "runtime"
            pin_file, marker_file = base / "mac-pins.env", base / "state" / ".qop28-maintenance"

            _build_source_tree(src1)
            # Simulate v1 policy BEFORE tpex-corporate-actions.live.json was added,
            # plus a real v1 base-only reader that ignores any sibling .live.json.
            p1_path = src1 / "deploy/runtime-external-inputs.json"
            p1 = json.loads(p1_path.read_text(encoding="utf-8"))
            p1["paths"] = [p for p in p1["paths"] if p != live_rel]
            p1_path.write_text(json.dumps(p1, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            v1_reader_rel = "podcast/tools/jp131-v1-base-reader.mjs"
            v1_reader_path = src1 / v1_reader_rel
            v1_reader_path.write_text(
                "import fs from 'node:fs'\n"
                "const doc = JSON.parse(fs.readFileSync('podcast/data/tpex-corporate-actions.json', 'utf8'))\n"
                "if (!doc || typeof doc.events !== 'object' || !Array.isArray(doc.windows)) process.exit(2)\n"
                "console.log(JSON.stringify({ ok: true, windowCount: doc.windows.length, has9998: Boolean(doc.events['9998']) }))\n",
                encoding="utf-8",
            )
            m1_path = src1 / "deploy/vm-runtime-manifest.json"
            m1 = json.loads(m1_path.read_text(encoding="utf-8"))
            m1["files"].append({"path": v1_reader_rel, "sha256": _sha256_bytes(v1_reader_path.read_bytes())})
            m1["files"].sort(key=lambda r: r["path"])
            m1_path.write_text(json.dumps(m1, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

            _build_source_tree(src2, bump_comment="jp131 v2")
            _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            self.assertTrue(cd_release.cmd_bootstrap_baseline(src1, rt, sha1)["ok"])

            # Runtime already has live.json before upgrading v1 -> v2.
            live_path = rt / live_rel
            live_v1 = (json.dumps({
                "windows": [{"from": "2026-11-01", "to": "2026-11-06", "source": "exDailyQ"}],
                "events": {"9999": [{"date": "2026-11-06", "cash": 1.5, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}]},
            }, indent=2) + "\n").encode("utf-8")
            live_path.write_bytes(live_v1)

            rel2 = rt / "releases" / sha2
            cd_release.cmd_prepare(src2, rt, rel2, sha2)
            act2 = cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)
            self.assertTrue(act2["ok"])
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha2, rt / "current")["ok"])
            # Upgrade must leave live.json untouched byte-for-byte.
            self.assertEqual(live_path.read_bytes(), live_v1)

            # While on v2, runtime appends another event to live.json.
            live_v2 = (json.dumps({
                "windows": [{"from": "2026-11-01", "to": "2026-11-13", "source": "exDailyQ"}],
                "events": {
                    "9999": [{"date": "2026-11-06", "cash": 1.5, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}],
                    "9998": [{"date": "2026-11-13", "cash": 2.5, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}],
                },
            }, indent=2) + "\n").encode("utf-8")
            live_path.write_bytes(live_v2)

            # Rollback v2 -> v1 must succeed and keep the newly added live.json data intact.
            rel1 = rt / "releases" / sha1
            rb = cd_release.cmd_rollback(rt, rel1, rt / "current")
            self.assertEqual(rb["status"], "ROLLED_BACK")
            self.assertEqual(live_path.read_bytes(), live_v2)
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha1, rt / "current")["ok"])

            # Post-rollback: execute the restored v1 base-only reader ignoring sibling live.json.
            node_bin = shutil.which("node")
            reader_cp = subprocess.run([node_bin, v1_reader_rel], cwd=str(rt.resolve()), capture_output=True, text=True, check=False)
            self.assertEqual(reader_cp.returncode, 0, reader_cp.stderr)
            reader_out = json.loads(reader_cp.stdout.strip())
            self.assertTrue(reader_out["ok"])
            self.assertFalse(reader_out["has9998"])
            # And the live file next to it never triggers RUNTIME_SOURCE_PIN_MISMATCH.
            check_js = (
                "import { verifyRuntime } from './podcast/tools/run-temporary-vm-lane.mjs';"
                f"console.log(verifyRuntime({str(rt.resolve())!r}, {{ env: {{ ...process.env, "
                f"PODCAST_VM_MANIFEST_SHA256: {_sha256_bytes((rt / 'deploy/vm-runtime-manifest.json').read_bytes())!r}, "
                f"PODCAST_VM_CONFIG_SHA256: {_sha256_bytes((rt / '.podcast-local.json').read_bytes())!r} }} }}));"
            )
            cp = subprocess.run([node_bin, "--input-type=module", "-e", check_js], cwd=str(rt.resolve()), capture_output=True, text=True, check=False)
            self.assertEqual(cp.returncode, 0, cp.stderr)

    def test_retired_python_bin_is_rejected_before_accessing_runtime(self):
        for command, args in (
            ("healthcheck", ["--expected-sha", "a" * 40, "--link", "unused"]),
            ("bootstrap-baseline", ["--source-dir", "unused", "--sha", "a" * 40]),
        ):
            with self.subTest(command=command):
                proc = subprocess.run(
                    [sys.executable, str(RELEASE_PY), command, "--runtime-root", "unused",
                     *args, "--python-bin=/unused/python"],
                    capture_output=True, text=True,
                )
                self.assertEqual(proc.returncode, 2, proc.stderr)
                self.assertIn("--python-bin", proc.stderr)
                self.assertIn("PODCAST_PYTHON_BIN", proc.stderr)

    def test_healthcheck_uses_pinned_python_and_never_falls_back(self) -> None:
        def _set_manifest_file(src_dir: Path, rel: str, content: str) -> None:
            target_file = src_dir / rel
            target_file.parent.mkdir(parents=True, exist_ok=True)
            target_file.write_text(content, encoding="utf-8")
            m_path = src_dir / "deploy" / "vm-runtime-manifest.json"
            manifest = json.loads(m_path.read_text(encoding="utf-8"))
            new_sha = _sha256_bytes(target_file.read_bytes())
            for row in manifest["files"]:
                if row["path"] == rel:
                    row["sha256"] = new_sha
            m_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        def _set_manifest_pinned_python(src_dir: Path, pinned_path: str) -> None:
            _set_manifest_file(
                src_dir,
                "podcast/tools/lib/pinned-python.json",
                json.dumps({
                    **json.loads((src_dir / "podcast/tools/lib/pinned-python.json").read_text(encoding="utf-8")),
                    "pinned_python": pinned_path,
                }) + "\n",
            )

        sha1 = "a" * 40
        saved_env = os.environ.pop("PODCAST_PYTHON_BIN", None)
        saved_disable = os.environ.pop("PODCAST_DISABLE_TELEGRAM_ALERT", None)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                base = Path(tmp)
                # Case A: host_cfg["python_binary"] points to Homebrew while pinned path is missing
                # -> must ignore host_cfg.python_binary, stop without notifying, never fall back to Homebrew.
                src = base / "src"
                rt = base / "rt"
                pin_file = base / "mac-pins.env"
                marker_file = base / ".qop28-maintenance"
                _setup_runtime_root(rt, pin_file, marker_file)
                _build_source_tree(src)
                missing_py = str(base / "no-such-python3.14")
                _set_manifest_pinned_python(src, missing_py)
                _populate_live_root_from_source(src, rt, pin_file)
                os.environ["PODCAST_PYTHON_BIN"] = sys.executable
                cd_release.cmd_bootstrap_baseline(src, rt, sha1)
                os.environ.pop("PODCAST_PYTHON_BIN", None)

                alert_log = base / "alert-calls.jsonl"
                fake_node = base / "fake-node.sh"
                fake_node.write_text(
                    "#!/bin/sh\n"
                    f"printf '%s\\n' \"$*\" >> '{alert_log}'\n"
                    "exit 0\n",
                    encoding="utf-8",
                )
                os.chmod(str(fake_node), 0o755)

                host_cfg_path = rt / ".cd-host-config.json"
                host_cfg = json.loads(host_cfg_path.read_text(encoding="utf-8"))
                real_node_bin = host_cfg["node_binary"]
                host_cfg["python_binary"] = "/opt/homebrew/bin/python3"
                host_cfg["node_binary"] = str(fake_node)
                host_cfg_path.write_text(json.dumps(host_cfg, indent=2) + "\n", encoding="utf-8")

                err = io.StringIO()
                with redirect_stderr(err), self.assertRaises(cd_release.ReleaseError) as ctx:
                    cd_release.cmd_healthcheck(rt, sha1, rt / "current")
                self.assertIn("PINNED_PYTHON_MISSING", err.getvalue())
                self.assertEqual(ctx.exception.code, "PYTHON_BINARY_NOT_FOUND")
                self.assertIn("PINNED_PYTHON_MISSING", str(ctx.exception))
                self.assertFalse(alert_log.exists(), "CD engine owns the notification")

                # Env override passes even while stale host_cfg.python_binary points to Homebrew.
                host_cfg["node_binary"] = real_node_bin
                host_cfg_path.write_text(json.dumps(host_cfg, indent=2) + "\n", encoding="utf-8")
                os.environ["PODCAST_PYTHON_BIN"] = sys.executable
                ok_env = cd_release.cmd_healthcheck(rt, sha1, rt / "current")
                self.assertTrue(ok_env["ok"])
                os.environ.pop("PODCAST_PYTHON_BIN", None)

                # Case B: valid pinned path in pinned-python.json passes with stale host_cfg.python_binary.
                case_ok = base / "case_ok"
                src2 = case_ok / "src"
                rt2 = case_ok / "rt"
                pin2 = case_ok / "mac-pins.env"
                marker2 = case_ok / ".qop28-maintenance"
                _setup_runtime_root(rt2, pin2, marker2)
                host_cfg2_path = rt2 / ".cd-host-config.json"
                host_cfg2 = json.loads(host_cfg2_path.read_text(encoding="utf-8"))
                host_cfg2["python_binary"] = "/opt/homebrew/bin/python3"
                host_cfg2_path.write_text(json.dumps(host_cfg2, indent=2) + "\n", encoding="utf-8")
                _build_source_tree(src2)
                _set_manifest_pinned_python(src2, sys.executable)
                _populate_live_root_from_source(src2, rt2, pin2)
                cd_release.cmd_bootstrap_baseline(src2, rt2, sha1)
                ok_pinned = cd_release.cmd_healthcheck(rt2, sha1, rt2 / "current")
                self.assertTrue(ok_pinned["ok"])
        finally:
            if saved_env is not None:
                os.environ["PODCAST_PYTHON_BIN"] = saved_env
            if saved_disable is not None:
                os.environ["PODCAST_DISABLE_TELEGRAM_ALERT"] = saved_disable

    def test_preflight_tls_failure_blocks_install_while_rollback_still_succeeds(self) -> None:
        sha1, sha2 = "a" * 40, "b" * 40
        with tempfile.TemporaryDirectory(prefix="p3-cd-tls-") as tmp:
            base = Path(tmp)
            src1, rt = base / "src1", base / "rt"
            pin_file, marker_file = base / "mac-pins.env", base / ".qop28-maintenance"
            _build_source_tree(src1)
            _setup_runtime_root(rt, pin_file, marker_file)
            _populate_live_root_from_source(src1, rt, pin_file)
            self.assertTrue(cd_release.cmd_bootstrap_baseline(src1, rt, sha1)["ok"])

            for mode, exp_rc, exp_text in (
                ("timeout", cd_release.EXIT_BUSY, "www.twse.com.tw"),
                ("import_error", 1, "_ssl"),
                ("cert", 1, "www.twse.com.tw"),
                ("cafile", 1, "cafile"),
            ):
                src_case = base / f"src-{mode}"
                _build_source_tree(src_case, tls_mode=mode)
                err = io.StringIO()
                with redirect_stderr(err):
                    rc = cd_release.main(["preflight", "--source-dir", str(src_case), "--runtime-root", str(rt), "--prev-sha", sha1])
                self.assertEqual(rc, exp_rc, f"{mode}: {err.getvalue()}")
                self.assertIn(exp_text, err.getvalue())

            rel1, rel2 = rt / "releases" / sha1, rt / "releases" / sha2
            src_cert = base / "src-cert"
            cd_release.cmd_prepare(src_cert, rt, rel2, sha2)
            self.assertTrue(cd_release.cmd_activate(rt, rel2, rt / "current", prev_sha=sha1)["ok"])
            self.assertTrue(cd_release.cmd_healthcheck(rt, sha2, rt / "current")["ok"])

            saved_env = os.environ.pop("PODCAST_PYTHON_BIN", None)
            try:
                rb = cd_release.cmd_rollback(rt, rel1, rt / "current")
                self.assertEqual(rb["status"], "ROLLED_BACK")
            finally:
                if saved_env is not None:
                    os.environ["PODCAST_PYTHON_BIN"] = saved_env


if __name__ == "__main__":
    unittest.main()
